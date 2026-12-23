use super::*;

pub async fn generate_bilty(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
) -> Result<impl IntoResponse, AppError> {
    let expires_at_chrono = current_user.bilty_access_expires_at.map(|dt| dt.to_chrono());
    // Tenants (sold-to transporters) never have the per-bilty payment
    // feature at all — they pay a platform subscription instead (see
    // handlers::tenants).
    let is_payment_exempt = current_user.tenant_id.is_some()
        || current_user.payment_exempt
        || current_user.role == Role::Superadmin;
    if !is_payment_exempt && is_past_deadline(expires_at_chrono) {
        return Err(AppError::new(
            StatusCode::PAYMENT_REQUIRED,
            "Payment required before bilty generation",
        ));
    }

    let consignment_no = match allocate_consignment_number(&state.db, current_user.tenant_id, current_user.id).await {
        Ok(number) => number,
        Err(AllocationError::NoNumbersAvailable) => {
            return Err(AppError::new(StatusCode::CONFLICT, NO_CONSIGNMENT_NUMBERS_ERROR))
        }
        Err(AllocationError::Database(err)) => {
            tracing::error!(error = %err, "consignment number allocation failed");
            return Err(AppError::internal("Failed to generate bilty number"));
        }
    };

    create_bilty_with_number(state, current_user, consignment_no).await
}

/// Shared by `generate_bilty` (auto-allocated number) and
/// `recreate_deleted_bilty` (a superadmin re-issuing a specific
/// previously-deleted number) — identical bilty-creation logic, the only
/// difference is where `consignment_no` comes from.
pub(super) async fn create_bilty_with_number(
    state: Arc<AppState>,
    current_user: UserRecord,
    consignment_no: i64,
) -> Result<impl IntoResponse, AppError> {
    let expires_at_chrono = current_user.bilty_access_expires_at.map(|dt| dt.to_chrono());
    let number_prefix = match current_user.tenant_id {
        Some(tenant_id) => {
            let tenant = state
                .db
                .collection::<crate::models::tenant::Tenant>("tenants")
                .find_one(doc! { "_id": tenant_id })
                .await
                .map_err(|_| AppError::internal("Failed to generate bilty number"))?
                .ok_or_else(|| AppError::internal("Failed to generate bilty number"))?;
            tenant.slug
        }
        None => "AHM".to_string(),
    };
    let prefix = format!("{}-{}", number_prefix, Utc::now().format("%Y"));
    let counter_doc = state
        .db
        .collection::<BiltyCounter>("biltycounters")
        .find_one_and_update(
            doc! { "prefix": &prefix },
            doc! { "$inc": { "counter": 1 } },
        )
        .upsert(true)
        .return_document(mongodb::options::ReturnDocument::After)
        .await
        .map_err(|_| AppError::internal("Failed to generate bilty number"))?
        .ok_or_else(|| AppError::internal("Failed to generate bilty number"))?;

    let bilty_number = format!(
        "{}-{:04}",
        prefix,
        counter_doc.counter
    );

    // `expiresAt = req.user.biltyAccessExpiresAt ? ... : getIndianMidnightDeadline()`.
    // `generate_bilty`'s own deadline gate already guarantees a future
    // `expires_at_chrono` there; the `recreate_deleted_bilty` path has no
    // such gate (a superadmin reissuing a number isn't "buying" access), so
    // a stale past expiry is treated the same as missing one here rather
    // than producing a bilty that's already expired at creation.
    //
    // A tenant's bilty never falls under AHM's daily per-bilty payment
    // window at all (they pay a platform subscription instead), so it
    // never gets today's midnight as its default deadline - only a real,
    // currently-active paid window (checked above) can set one.
    let expires_at = match expires_at_chrono {
        Some(dt) if dt > Utc::now() => dt,
        _ if current_user.tenant_id.is_some() => no_real_deadline(),
        _ => indian_midnight_deadline(Utc::now()),
    };

    let payment_amount = current_user.bilty_access_amount.unwrap_or(DEFAULT_BILTY_ACCESS_AMOUNT);
    let payment_paid_at = current_user.bilty_access_paid_at.map(|dt| dt.to_chrono()).unwrap_or_else(Utc::now);

    let bilty = Bilty {
        id: ObjectId::new(),
        bilty_number: bilty_number.clone(),
        consignment_no: Some(consignment_no),
        created_by: current_user.id,
        form_data: Document::new(),
        status: Some(if is_past_deadline(Some(expires_at)) {
            BiltyStatus::Expired
        } else {
            BiltyStatus::Draft
        }),
        payment_amount: Some(payment_amount),
        payment_paid_at: Some(BsonDateTime::from_chrono(payment_paid_at)),
        payment_expires_at: Some(BsonDateTime::from_chrono(expires_at)),
        expires_at: Some(BsonDateTime::from_chrono(expires_at)),
        freight_adjustment: None,
        extra_paid: None,
        gst_charge_paid: None,
        printed_at: None,
        created_at: Some(BsonDateTime::now()),
        tenant_id: current_user.tenant_id,
    };

    state
        .db
        .collection::<Bilty>("bilties")
        .insert_one(&bilty)
        .await
        .map_err(|_| AppError::internal("Failed to generate bilty number"))?;

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "message": "Bilty reserved",
            "biltyId": bilty.id.to_hex(),
            "biltyNumber": bilty_number,
            "consignmentNo": consignment_no,
            "expiresAt": to_iso_string(bilty.expires_at),
            "paymentAmount": payment_amount,
        })),
    ))
}

#[derive(Debug, Deserialize, Default)]
pub struct PurchaseAccessRequest {
    #[serde(rename = "freightAmount")]
    pub freight_amount: Option<Value>,
}

pub async fn purchase_bilty_access(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Json(body): Json<PurchaseAccessRequest>,
) -> Result<impl IntoResponse, AppError> {
    let freight_amount = body
        .freight_amount
        .as_ref()
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite() && *v > 0.0)
        .ok_or_else(|| bad_request("A valid freight amount greater than zero is required"))?;

    let users = state.db.collection::<Document>("users");
    let user_doc = users
        .find_one(doc! { "_id": current_user.id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "User not found"))?;

    if !user_doc.get_bool("isActive").unwrap_or(true) {
        return Err(AppError::new(
            StatusCode::FORBIDDEN,
            "Your account has been disabled",
        ));
    }

    let now = Utc::now();
    let existing_expiry = user_doc
        .get_datetime("biltyAccessExpiresAt")
        .ok()
        .map(|dt| dt.to_chrono());
    let has_existing_access = existing_expiry.map(|expiry| expiry >= now).unwrap_or(false);

    let expires_at = if has_existing_access {
        existing_expiry.unwrap()
    } else {
        indian_midnight_deadline(now)
    };

    let bilty_access_amount = get_bilty_access_amount(freight_amount);

    let mut update = doc! {
        "biltyAccessExpiresAt": BsonDateTime::from_chrono(expires_at),
        "biltyAccessAmount": bilty_access_amount,
        "biltyAccessFreightAmount": freight_amount,
    };
    if !has_existing_access {
        update.insert("biltyAccessPaidAt", BsonDateTime::from_chrono(now));
    }

    // Credit from earlier (e.g. a lower GST charge) is taken off this new payment.
    let existing_credit = user_doc.get_f64("creditBalance").unwrap_or(0.0);
    let credit_used = if has_existing_access { 0.0 } else { round2(existing_credit.min(bilty_access_amount).max(0.0)) };

    users
        .update_one(doc! { "_id": current_user.id }, doc! { "$set": update })
        .await?;
    if credit_used > 0.0 {
        apply_credit(&state.db, current_user.id, -credit_used).await?;
    }

    let paid_at = if has_existing_access {
        user_doc.get_datetime("biltyAccessPaidAt").ok().copied()
    } else {
        Some(BsonDateTime::from_chrono(now))
    };

    Ok(Json(json!({
        "message": "Bilty access activated",
        "user": {
            "id": current_user.id.to_hex(),
            "name": current_user.name,
            "phone": current_user.phone,
            "role": current_user.role,
            "isActive": current_user.is_active,
            "biltyAccessPaidAt": to_iso_string(paid_at),
            "biltyAccessExpiresAt": to_iso_string(Some(BsonDateTime::from_chrono(expires_at))),
            "biltyAccessAmount": bilty_access_amount,
            "biltyAccessFreightAmount": freight_amount,
            "creditBalance": round2(existing_credit - credit_used),
        },
        "creditUsed": credit_used,
    })))
}
