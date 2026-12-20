use super::*;

/// POST /api/bilty/:id/print — records the first print. From then on only a
/// superadmin may change the bilty. Idempotent.
pub async fn mark_printed(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    let object_id = ObjectId::parse_str(&id).map_err(|_| bad_request("Invalid bilty id"))?;
    let collection = state.db.collection::<Bilty>("bilties");
    let bilty = collection
        .find_one(doc! { "_id": object_id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Bilty not found"))?;

    let same_tenant = bilty.tenant_id == current_user.tenant_id;
    if (!same_tenant || bilty.created_by != current_user.id) && !(same_tenant && can_manage_all_bilties(current_user.role)) {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    let printed_at = match bilty.printed_at {
        Some(existing) => existing,
        None => {
            let now = BsonDateTime::now();
            collection
                .update_one(
                    // `printedAt: null` matches both a missing field and a stored null.
                    doc! { "_id": object_id, "printedAt": mongodb::bson::Bson::Null },
                    doc! { "$set": { "printedAt": now } },
                )
                .await?;
            now
        }
    };

    Ok(Json(json!({ "printedAt": to_iso_string(Some(printed_at)) })))
}

/// GET /api/bilty/:id/revisions — superadmin only. Backed-up printed
/// versions of a bilty, newest first.
pub async fn get_revisions(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    require_role(&current_user, &[Role::Superadmin])?;
    let object_id = ObjectId::parse_str(&id).map_err(|_| bad_request("Invalid bilty id"))?;

    let mut owned_filter = crate::utils::tenant::tenant_filter(current_user.tenant_id);
    owned_filter.insert("_id", object_id);
    state
        .db
        .collection::<Bilty>("bilties")
        .find_one(owned_filter)
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Bilty not found"))?;

    let cursor = state
        .db
        .collection::<Document>("biltyrevisions")
        .find(doc! { "biltyId": object_id })
        .sort(doc! { "replacedAt": -1 })
        .await?;
    let docs: Vec<Document> = cursor.try_collect().await?;

    let revisions: Vec<Value> = docs
        .iter()
        .map(|d| {
            json!({
                "_id": d.get_object_id("_id").map(|o| o.to_hex()).unwrap_or_default(),
                "formData": d.get_document("formData").ok().and_then(|f| serde_json::to_value(f).ok()).unwrap_or_else(|| json!({})),
                "replacedAt": to_iso_string(d.get_datetime("replacedAt").ok().copied()),
                "changedByName": d.get_str("changedByName").unwrap_or_default(),
            })
        })
        .collect();

    Ok(Json(revisions))
}
