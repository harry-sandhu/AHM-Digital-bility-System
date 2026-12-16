use mongodb::bson::{doc, oid::ObjectId, Bson, Document};

/// The standard `tenantId` filter clause for a query that must stay inside
/// one tenant's data. `None` serializes to BSON null, which matches both an
/// explicit null and a missing field — so this scopes the platform's own
/// (AHM) documents, which predate the `tenantId` field entirely, with no
/// backfill needed.
pub fn tenant_filter(tenant_id: Option<ObjectId>) -> Document {
    let value = match tenant_id {
        Some(id) => Bson::ObjectId(id),
        None => Bson::Null,
    };
    doc! { "tenantId": value }
}
