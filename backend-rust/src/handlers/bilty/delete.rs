use super::*;

/// `deleteBilty` (backend/src/controllers/biltyController.ts). Node's route
/// already enforces superadmin via `authorize("superadmin")` middleware
/// before the controller ever runs, which makes the controller's own
/// `role !== "superadmin"` check (with its *different* message,
/// "Superadmin access required") dead code in practice — `require_role`
/// here reproduces the message that's actually reachable ("Access denied"),
/// consistent with every other superadmin-only handler in this port.
pub async fn delete_bilty(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    require_role(&current_user, &[Role::Superadmin])?;

    let object_id =
        ObjectId::parse_str(&id).map_err(|_| AppError::internal("Failed to delete bilty"))?;

    let bilty = state
        .db
        .collection::<Bilty>("bilties")
        .find_one_and_delete(doc! { "_id": object_id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Bilty not found"))?;

    // Deliberately no `isActive` filter here — a currently-deactivated
    // range still gets its `nextNumber` reclaimed if it numerically
    // contains the freed number, matching Node's query exactly.
    if let Some(consignment_no) = bilty.consignment_no {
        let range = state
            .db
            .collection::<NumberRange>("numberranges")
            .find_one(doc! {
                "rangeStart": { "$lte": consignment_no },
                "rangeEnd": { "$gte": consignment_no },
                "$or": [
                    { "scope": "master" },
                    { "scope": "personal", "userId": bilty.created_by },
                ],
            })
            .await?;

        if let Some(range) = range {
            // Only quarantine this as a genuine mid-sequence gap if a higher
            // number in the range has actually been issued to someone else —
            // otherwise this was the newest number ever given out, and
            // nothing is lost by just handing it straight back to normal
            // auto-allocation instead of making a superadmin reissue it.
            if has_higher_used_number(&state.db, consignment_no, range.range_end).await? {
                state
                    .db
                    .collection::<Document>("deletednumbers")
                    .insert_one(doc! {
                        "consignmentNo": consignment_no,
                        "rangeId": range.id,
                        "originalBiltyNumber": &bilty.bilty_number,
                        "deletedBy": current_user.id,
                        "deletedByName": &current_user.name,
                        "deletedAt": BsonDateTime::now(),
                    })
                    .await?;
            }

            reset_range_to_first_available(&state.db, range.id).await?;
        }
    }

    Ok(Json(json!({ "message": "Bilty deleted successfully" })))
}
