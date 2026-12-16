use mongodb::bson::{oid::ObjectId, DateTime as BsonDateTime};
use serde::{Deserialize, Serialize};

/// A consignment number freed by deleting its bilty, kept out of the normal
/// allocation pool so no other user's auto-generated bilty can pick it back
/// up. Only a superadmin can see and reuse one of these, via the
/// "Deleted Numbers" list.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeletedNumber {
    #[serde(rename = "_id")]
    pub id: ObjectId,
    #[serde(rename = "consignmentNo")]
    pub consignment_no: i64,
    #[serde(rename = "rangeId")]
    pub range_id: ObjectId,
    #[serde(rename = "originalBiltyNumber")]
    pub original_bilty_number: String,
    #[serde(rename = "deletedBy")]
    pub deleted_by: ObjectId,
    #[serde(rename = "deletedByName")]
    pub deleted_by_name: String,
    #[serde(rename = "deletedAt")]
    pub deleted_at: BsonDateTime,
    /// `None` = the platform's own (AHM) tenant. See models::tenant.
    #[serde(rename = "tenantId", default)]
    pub tenant_id: Option<ObjectId>,
}
