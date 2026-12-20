use crate::models::{
    bilty::ConsignmentNoOnly,
    number_range::NumberRange,
};
use futures_util::TryStreamExt;
use mongodb::{
    bson::{doc, oid::ObjectId, Document},
    Database,
};
use std::collections::HashSet;

pub const NO_CONSIGNMENT_NUMBERS_ERROR: &str = "No consignment numbers available. Contact admin.";

pub enum AllocationError {
    NoNumbersAvailable,
    Database(mongodb::error::Error),
}

impl From<mongodb::error::Error> for AllocationError {
    fn from(err: mongodb::error::Error) -> Self {
        AllocationError::Database(err)
    }
}

/// `findAvailableRanges` — personal ranges (oldest first) always tried
/// before master ranges (oldest first), regardless of relative age between
/// the two groups.
async fn find_available_ranges(
    db: &Database,
    tenant_id: Option<ObjectId>,
    user_id: ObjectId,
) -> mongodb::error::Result<Vec<NumberRange>> {
    let mut personal_filter = crate::utils::tenant::tenant_filter(tenant_id);
    personal_filter.insert("scope", "personal");
    personal_filter.insert("userId", user_id);
    personal_filter.insert("isActive", true);
    let personal_cursor = db
        .collection::<NumberRange>("numberranges")
        .find(personal_filter)
        .sort(doc! { "createdAt": 1 })
        .await?;
    let mut ranges: Vec<NumberRange> = personal_cursor.try_collect().await?;

    let mut master_filter = crate::utils::tenant::tenant_filter(tenant_id);
    master_filter.insert("scope", "master");
    master_filter.insert("isActive", true);
    let master_cursor = db
        .collection::<NumberRange>("numberranges")
        .find(master_filter)
        .sort(doc! { "createdAt": 1 })
        .await?;
    let master: Vec<NumberRange> = master_cursor.try_collect().await?;

    ranges.extend(master);
    Ok(ranges)
}

/// Numbers in-use by a live bilty, plus numbers freed by deleting a bilty
/// but not yet reused by a superadmin — both are off-limits to normal
/// auto-allocation, so a deleted number only ever comes back via the
/// superadmin-only "Deleted Numbers" flow.
async fn get_used_numbers(
    db: &Database,
    tenant_id: Option<ObjectId>,
    range_start: i64,
    range_end: i64,
) -> mongodb::error::Result<HashSet<i64>> {
    let mut filter = crate::utils::tenant::tenant_filter(tenant_id);
    filter.insert("consignmentNo", doc! { "$gte": range_start, "$lte": range_end });
    let cursor = db
        .collection::<ConsignmentNoOnly>("bilties")
        .find(filter.clone())
        .projection(doc! { "consignmentNo": 1 })
        .await?;
    let records: Vec<ConsignmentNoOnly> = cursor.try_collect().await?;
    let mut used: HashSet<i64> = records.into_iter().filter_map(|r| r.consignment_no).collect();

    let deleted_cursor = db
        .collection::<ConsignmentNoOnly>("deletednumbers")
        .find(filter)
        .projection(doc! { "consignmentNo": 1 })
        .await?;
    let deleted_records: Vec<ConsignmentNoOnly> = deleted_cursor.try_collect().await?;
    used.extend(deleted_records.into_iter().filter_map(|r| r.consignment_no));

    Ok(used)
}

/// Module 4b optimization: `range.nextNumber` is always a valid lower bound
/// on the true first-free number (the only place it moves backward is
/// `reset_range_to_first_available`, which always recomputes it correctly),
/// so try it directly via a single targeted existence check instead of
/// fetching every used number in the range. Falls back to the Module 4a
/// full-scan behavior whenever the hint is stale or out of bounds — full
/// correctness is preserved either way, this only changes the common case
/// from O(range size) to O(1).
async fn find_candidate(
    db: &Database,
    tenant_id: Option<ObjectId>,
    range: &NumberRange,
) -> mongodb::error::Result<i64> {
    let hinted = range.next_number.max(range.range_start);

    if hinted <= range.range_end {
        let mut hinted_filter = crate::utils::tenant::tenant_filter(tenant_id);
        hinted_filter.insert("consignmentNo", hinted);
        let hinted_is_used = db
            .collection::<ConsignmentNoOnly>("bilties")
            .find_one(hinted_filter.clone())
            .await?
            .is_some();
        let hinted_is_deleted = db
            .collection::<ConsignmentNoOnly>("deletednumbers")
            .find_one(hinted_filter)
            .await?
            .is_some();

        if !hinted_is_used && !hinted_is_deleted {
            return Ok(hinted);
        }
    }

    let used_numbers = get_used_numbers(db, tenant_id, range.range_start, range.range_end).await?;
    let mut candidate = range.range_start;
    while candidate <= range.range_end && used_numbers.contains(&candidate) {
        candidate += 1;
    }
    Ok(candidate)
}

/// `allocateConsignmentNumber` (backend/src/utils/numberRange.ts), with the
/// Module 4b candidate-selection optimization above layered in as an
/// isolated diff over the Module 4a faithful port — every other piece
/// (CAS semantics, personal-before-master ordering, fallthrough-to-next-
/// range on a lock loss, the 100-attempt retry loop) is unchanged.
pub async fn allocate_consignment_number(
    db: &Database,
    tenant_id: Option<ObjectId>,
    user_id: ObjectId,
) -> Result<i64, AllocationError> {
    for _attempt in 0..100 {
        let ranges = find_available_ranges(db, tenant_id, user_id).await?;
        if ranges.is_empty() {
            return Err(AllocationError::NoNumbersAvailable);
        }

        for range in ranges {
            let candidate = find_candidate(db, tenant_id, &range).await?;

            if candidate > range.range_end {
                db.collection::<Document>("numberranges")
                    .update_one(
                        doc! { "_id": range.id, "isActive": true },
                        doc! { "$set": { "nextNumber": candidate, "isExhausted": true } },
                    )
                    .await?;
                continue;
            }

            // Optimistic lock on the `nextNumber` value just read — a CAS
            // loss here falls through to the next range in this same
            // attempt (not a retry of this range); only the next outer
            // attempt re-reads this range fresh.
            let result = db
                .collection::<Document>("numberranges")
                .update_one(
                    doc! { "_id": range.id, "nextNumber": range.next_number, "isActive": true },
                    doc! { "$set": { "nextNumber": candidate + 1, "isExhausted": candidate >= range.range_end } },
                )
                .await?;

            if result.matched_count == 1 {
                return Ok(candidate);
            }
        }
    }

    Err(AllocationError::NoNumbersAvailable)
}

/// Whether any real bilty already holds a consignment number higher than
/// `consignment_no` within the same range (bounded by `range_end`) — used to
/// decide if a freed number is a genuine mid-sequence gap (needs the
/// superadmin-only Deleted Numbers flow) or just the trailing edge of the
/// sequence (nothing was ever issued past it, so it's safe to hand straight
/// back to normal auto-allocation instead).
pub async fn has_higher_used_number(
    db: &Database,
    tenant_id: Option<ObjectId>,
    consignment_no: i64,
    range_end: i64,
) -> mongodb::error::Result<bool> {
    let mut filter = crate::utils::tenant::tenant_filter(tenant_id);
    filter.insert("consignmentNo", doc! { "$gt": consignment_no, "$lte": range_end });
    let higher = db.collection::<Document>("bilties").find_one(filter).await?;
    Ok(higher.is_some())
}

/// One-time-per-boot fix for `deletednumbers` entries inserted before the
/// "only quarantine genuine mid-sequence gaps" rule above existed: anything
/// sitting in there with nothing actually issued above it gets removed, and
/// its range reset so normal auto-allocation picks the number back up.
/// Idempotent — a clean boot finds nothing to do.
pub async fn cleanup_stale_deleted_numbers(db: &Database) -> mongodb::error::Result<u64> {
    let cursor = db
        .collection::<crate::models::deleted_number::DeletedNumber>("deletednumbers")
        .find(doc! {})
        .await?;
    let entries: Vec<_> = cursor.try_collect().await?;

    let mut cleaned = 0u64;
    let mut ranges_to_reset: HashSet<ObjectId> = HashSet::new();

    for entry in entries {
        let range = db
            .collection::<NumberRange>("numberranges")
            .find_one(doc! { "_id": entry.range_id })
            .await?;
        let Some(range) = range else { continue };

        if !has_higher_used_number(db, entry.tenant_id, entry.consignment_no, range.range_end).await? {
            db.collection::<Document>("deletednumbers")
                .delete_one(doc! { "_id": entry.id })
                .await?;
            ranges_to_reset.insert(entry.range_id);
            cleaned += 1;
        }
    }

    for range_id in ranges_to_reset {
        reset_range_to_first_available(db, range_id).await?;
    }

    Ok(cleaned)
}

/// `resetRangeToFirstAvailable` (backend/src/utils/numberRange.ts) — used
/// by `deleteBilty` to reclaim a freed consignment number. Always does a
/// full rescan (there's no stale hint to seed from here, since the whole
/// point is recomputing `nextNumber` from scratch after a deletion).
pub async fn reset_range_to_first_available(
    db: &Database,
    range_id: ObjectId,
) -> mongodb::error::Result<()> {
    let range = db
        .collection::<NumberRange>("numberranges")
        .find_one(doc! { "_id": range_id })
        .await?;

    let Some(range) = range else {
        return Ok(());
    };

    let used_numbers = get_used_numbers(db, range.tenant_id, range.range_start, range.range_end).await?;
    let mut next_number = range.range_start;
    while next_number <= range.range_end && used_numbers.contains(&next_number) {
        next_number += 1;
    }

    db.collection::<Document>("numberranges")
        .update_one(
            doc! { "_id": range_id },
            doc! { "$set": { "nextNumber": next_number, "isExhausted": next_number > range.range_end } },
        )
        .await?;

    Ok(())
}
