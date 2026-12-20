use super::*;

pub async fn get_my_bilty(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
) -> Result<impl IntoResponse, AppError> {
    let cursor = state
        .db
        .collection::<Bilty>("bilties")
        .find(doc! { "createdBy": current_user.id })
        .sort(doc! { "createdAt": -1 })
        .await?;

    let bilties: Vec<Bilty> = cursor.try_collect().await?;
    let mut responses = Vec::with_capacity(bilties.len());
    for bilty in &bilties {
        responses.push(build_bilty_response(&state, bilty).await);
    }

    Ok(Json(responses))
}

pub async fn get_bilty_by_id(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    let object_id =
        ObjectId::parse_str(&id).map_err(|_| AppError::internal("Failed to fetch bilty"))?;

    let bilty = state
        .db
        .collection::<Bilty>("bilties")
        .find_one(doc! { "_id": object_id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Bilty not found"))?;

    let same_tenant = bilty.tenant_id == current_user.tenant_id;
    if (bilty.created_by != current_user.id || !same_tenant)
        && !(can_manage_all_bilties(current_user.role) && same_tenant)
    {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    Ok(Json(build_bilty_response(&state, &bilty).await))
}

pub async fn get_all_bilty(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
) -> Result<impl IntoResponse, AppError> {
    require_role(&current_user, &[Role::Superadmin])?;

    let cursor = state
        .db
        .collection::<Bilty>("bilties")
        .find(crate::utils::tenant::tenant_filter(current_user.tenant_id))
        .sort(doc! { "createdAt": -1 })
        .await?;

    let bilties: Vec<Bilty> = cursor.try_collect().await?;
    let mut responses = Vec::with_capacity(bilties.len());
    for bilty in &bilties {
        responses.push(build_bilty_response(&state, bilty).await);
    }

    Ok(Json(responses))
}
