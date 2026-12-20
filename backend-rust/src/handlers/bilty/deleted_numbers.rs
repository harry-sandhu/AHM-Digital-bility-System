use super::*;
use crate::models::deleted_number::DeletedNumber;

/// GET /api/bilty/deleted-numbers — superadmin only. Consignment numbers
/// freed by deleting a bilty, newest first, available to re-issue.
pub async fn list_deleted_numbers(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
) -> Result<impl IntoResponse, AppError> {
    require_role(&current_user, &[Role::Superadmin])?;

    let cursor = state
        .db
        .collection::<DeletedNumber>("deletednumbers")
        .find(crate::utils::tenant::tenant_filter(current_user.tenant_id))
        .sort(doc! { "deletedAt": -1 })
        .await?;
    let entries: Vec<DeletedNumber> = cursor.try_collect().await?;

    let response: Vec<Value> = entries
        .iter()
        .map(|entry| {
            json!({
                "consignmentNo": entry.consignment_no,
                "originalBiltyNumber": entry.original_bilty_number,
                "deletedByName": entry.deleted_by_name,
                "deletedAt": to_iso_string(Some(entry.deleted_at)),
            })
        })
        .collect();

    Ok(Json(response))
}

/// POST /api/bilty/deleted-numbers/:consignmentNo/recreate — superadmin
/// only. Issues a brand-new bilty reusing a specific previously-deleted
/// consignment number, then removes it from the deleted list so it can't
/// be reused twice.
pub async fn recreate_deleted_bilty(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Path(consignment_no): Path<i64>,
) -> Result<impl IntoResponse, AppError> {
    require_role(&current_user, &[Role::Superadmin])?;

    let mut filter = crate::utils::tenant::tenant_filter(current_user.tenant_id);
    filter.insert("consignmentNo", consignment_no);
    let deleted = state
        .db
        .collection::<Document>("deletednumbers")
        .find_one_and_delete(filter)
        .await?
        .ok_or_else(|| {
            AppError::new(
                StatusCode::NOT_FOUND,
                "That consignment number is not in the deleted-numbers list",
            )
        })?;

    match super::generate::create_bilty_with_number(state.clone(), current_user, consignment_no).await {
        Ok(response) => Ok(response),
        Err(err) => {
            // Put the entry back — the bilty wasn't actually created, so the
            // number is still "deleted and available", not reused.
            state
                .db
                .collection::<Document>("deletednumbers")
                .insert_one(deleted)
                .await?;
            Err(err)
        }
    }
}
