//! Bilty (consignment note) handlers, split by responsibility:
//! - `generate` — reserving a bilty number and paying for bilty access
//! - `update` — editing a bilty's form data (freight tiers, GST charge, backups)
//! - `read` — fetching one bilty / "my bilties" / "all bilties"
//! - `delete` — deleting a bilty and reclaiming its consignment number
//! - `scan` — OCR bill-scanning to pre-fill a bilty
//! - `print` — marking a bilty printed and reading its backed-up revisions
//!
//! This file holds only what's shared across those: common imports, small
//! formatting/parsing helpers, and `build_bilty_response` (the single place
//! that turns a `Bilty` document into its API shape).

use crate::{
    error::AppError,
    middleware::auth::require_role,
    models::{
        bilty::{Bilty, BiltyStatus},
        bilty_counter::BiltyCounter,
        number_range::NumberRange,
        user::{Role, UserRecord},
    },
    state::AppState,
    utils::{
        bill_extraction::extract_bill_fields,
        datetime::{indian_midnight_deadline, is_past_deadline, no_real_deadline},
        number_allocation::{
            allocate_consignment_number, cleanup_stale_deleted_numbers, has_higher_used_number,
            reset_range_to_first_available, AllocationError, NO_CONSIGNMENT_NUMBERS_ERROR,
        },
        ocr::extract_text_from_pdf,
        pricing::get_bilty_access_amount,
    },
};
use axum::{
    extract::{Multipart, Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use chrono::Utc;
use futures_util::TryStreamExt;
use mongodb::bson::{doc, oid::ObjectId, DateTime as BsonDateTime, Document};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;

mod delete;
mod deleted_numbers;
mod generate;
mod print;
mod read;
mod scan;
mod update;

pub use delete::delete_bilty;
pub use deleted_numbers::{list_deleted_numbers, recreate_deleted_bilty};
pub use generate::{generate_bilty, purchase_bilty_access};
pub use print::{get_revisions, mark_printed};
pub use read::{get_all_bilty, get_bilty_by_id, get_my_bilty};
pub use scan::extract_bill_data;
pub use update::update_bilty;

fn bad_request(message: impl Into<String>) -> AppError {
    AppError::new(StatusCode::BAD_REQUEST, message)
}

const DEFAULT_BILTY_ACCESS_AMOUNT: f64 = 200.0;

/// When the Transporter pays the GST ("GST Paid By" = Transporter), the user
/// pays this share of the bilty's freight.
const GST_CHARGE_RATE: f64 = 0.05;

fn round2(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

/// Adds `delta` (negative = spend) to a user's credit balance. Uses an
/// aggregation-pipeline update so it works whether the field is missing, null
/// or a number (a plain `$inc` fails on null), and never goes below zero.
async fn apply_credit(db: &mongodb::Database, user_id: ObjectId, delta: f64) -> Result<(), mongodb::error::Error> {
    db.collection::<Document>("users")
        .update_one(
            doc! { "_id": user_id },
            vec![doc! { "$set": { "creditBalance": { "$max": [
                0.0,
                { "$add": [ { "$ifNull": [ { "$convert": { "input": "$creditBalance", "to": "double", "onError": 0.0, "onNull": 0.0 } }, 0.0 ] }, delta ] }
            ] } } }],
        )
        .await?;
    Ok(())
}

/// backend/src/controllers/biltyController.ts's `BILTY_FORM_FIELDS`,
/// ported verbatim and in the same order, plus the "kgn" bilty-format
/// fields (see BiltyFormState on the frontend) appended at the end — these
/// only ever get a value for a tenant on that format, but the whitelist
/// itself has no per-tenant concept, so every field is always accepted.
const BILTY_FORM_FIELDS: &[&str] = &[
    "lorryNo", "invoiceNoDate", "invoiceDate", "deliveryAddress", "phoneNo",
    "insuranceCompany", "insurancePolicyNo", "insuranceDate", "insuranceCertNo", "insuranceAmount",
    "biltyNumber", "gstPaidBy", "basisOfBooking", "consignorAddress", "consignorGstin",
    "consigneeAddress", "consigneeGstin", "consignmentNo", "biltyDate", "from", "to",
    "packages", "methodOfPacking", "description", "actualWt", "chargedWt", "rate", "amount",
    "freight", "labour", "gstCharges", "biltyCharges", "kanta", "grandTotal", "advance",
    "balanceAmt", "declaredValue", "driver", "remarks", "bookingClerk",
    "eWayBillNo", "invoiceValue", "dimensionLxWxH", "cft", "declaredWeight", "surcharge",
    "collectionCharges", "doorDelCharges", "stCharges", "otherCharges", "cenvatCopyAttached",
    "riskType", "freightPayableBy", "gstinPayableBy",
];

/// A cap that doesn't exist in the Node version at all (the audit flagged
/// this as unvalidated) — generous enough that no legitimate form value
/// could ever hit it, so it changes behavior only for abuse, not for any
/// real user.
const MAX_FORM_FIELD_LEN: usize = 5000;

/// `pickBiltyFormFields` + per-field type/length validation (the hardening
/// the audit asked for). Returns `Ok(None)` for an absent key — preserving
/// Node's exact "only copy if `field in input`" semantics — not an
/// empty-string default.
fn extract_form_field(form_data: &Value, key: &str) -> Result<Option<String>, AppError> {
    match form_data.get(key) {
        None => Ok(None),
        Some(Value::String(s)) => {
            if s.chars().count() > MAX_FORM_FIELD_LEN {
                Err(bad_request(format!(
                    "Field '{key}' exceeds the maximum allowed length"
                )))
            } else {
                Ok(Some(s.clone()))
            }
        }
        Some(_) => Err(bad_request(format!("Field '{key}' must be a string"))),
    }
}

/// `parseAmount` ported verbatim: strip commas, parse, non-finite/missing -> 0.
fn parse_amount(value: Option<&str>) -> f64 {
    let cleaned: String = value.unwrap_or("").chars().filter(|c| *c != ',').collect();
    cleaned.trim().parse::<f64>().ok().filter(|v| v.is_finite()).unwrap_or(0.0)
}

/// `formatAmount` ported verbatim: whole numbers print bare, fractional
/// values round to 2 decimals and trim trailing zeros (never "500.00").
fn format_amount(value: f64) -> String {
    if value == value.trunc() {
        return format!("{}", value.trunc() as i64);
    }

    let rounded = (value * 100.0).round() / 100.0;
    if rounded == rounded.trunc() {
        return format!("{}", rounded.trunc() as i64);
    }

    format!("{rounded:.2}").trim_end_matches('0').trim_end_matches('.').to_string()
}

/// Plain `String(number)` semantics (no forced rounding) — used for
/// `String(req.user.biltyAccessFreightAmount)`, distinct from
/// `formatAmount`'s rounding-to-2-decimals behavior.
fn format_js_number(value: f64) -> String {
    if value == value.trunc() && value.abs() < 1e15 {
        format!("{}", value.trunc() as i64)
    } else {
        value.to_string()
    }
}

fn to_iso_string(value: Option<BsonDateTime>) -> Option<String> {
    value.map(|dt| dt.to_chrono().format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string())
}

fn can_manage_all_bilties(role: Role) -> bool {
    role == Role::Superadmin
}

/// `getBiltyStatus` — the response's `status` is always recomputed from
/// the *current* expiry, never just echoed from the stored field.
fn computed_status(expires_at: Option<BsonDateTime>, stored_status: Option<BiltyStatus>) -> &'static str {
    let expired = expires_at
        .map(|dt| is_past_deadline(Some(dt.to_chrono())))
        .unwrap_or(true);

    if !expired {
        "draft"
    } else {
        match stored_status {
            Some(BiltyStatus::Draft) | None => "draft",
            Some(BiltyStatus::Expired) => "expired",
        }
    }
}

/// `serializeRange`-equivalent for a bilty: the raw document plus the
/// recomputed `status`, with `createdBy` populated the same way
/// `.populate("createdBy", "name phone role")` does.
async fn build_bilty_response(state: &Arc<AppState>, bilty: &Bilty) -> Value {
    let created_by = state
        .db
        .collection::<Document>("users")
        .find_one(doc! { "_id": bilty.created_by })
        .projection(doc! { "name": 1, "phone": 1, "role": 1 })
        .await
        .ok()
        .flatten();

    let created_by_value = created_by.map(|doc| {
        json!({
            "_id": bilty.created_by.to_hex(),
            "name": doc.get_str("name").unwrap_or_default(),
            "phone": doc.get_str("phone").unwrap_or_default(),
            "role": doc.get_str("role").unwrap_or_default(),
        })
    });

    let form_data_value =
        serde_json::to_value(&bilty.form_data).unwrap_or_else(|_| json!({}));

    let mut value = json!({
        "_id": bilty.id.to_hex(),
        "biltyNumber": bilty.bilty_number,
        "formData": form_data_value,
        "status": computed_status(bilty.expires_at, bilty.status),
    });

    if let Some(n) = bilty.consignment_no {
        value["consignmentNo"] = json!(n);
    }
    if let Some(amount) = bilty.payment_amount {
        value["paymentAmount"] = json!(amount);
    }
    if let Some(s) = to_iso_string(bilty.printed_at) {
        value["printedAt"] = json!(s);
    }
    if let Some(paid) = bilty.gst_charge_paid {
        value["gstChargePaid"] = json!(paid);
    }
    if let Some(adjustment) = bilty.freight_adjustment {
        value["freightAdjustment"] = json!(adjustment);
    }
    if let Some(extra) = bilty.extra_paid {
        value["extraPaid"] = json!(extra);
    }
    if let Some(s) = to_iso_string(bilty.payment_paid_at) {
        value["paymentPaidAt"] = json!(s);
    }
    if let Some(s) = to_iso_string(bilty.payment_expires_at) {
        value["paymentExpiresAt"] = json!(s);
    }
    if let Some(s) = to_iso_string(bilty.expires_at) {
        value["expiresAt"] = json!(s);
    }
    if let Some(s) = to_iso_string(bilty.created_at) {
        value["createdAt"] = json!(s);
    }
    if let Some(created_by_value) = created_by_value {
        value["createdBy"] = created_by_value;
    }

    value
}
