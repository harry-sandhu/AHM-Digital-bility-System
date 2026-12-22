use super::*;

#[derive(Debug, Deserialize, Default)]
pub struct UpdateBiltyRequest {
    #[serde(rename = "formData")]
    pub form_data: Option<Value>,
    /// Set by the client after the user accepts the "pay extra" popup when
    /// a freight change moves the bilty into a more expensive tier.
    #[serde(rename = "confirmExtraPayment", default)]
    pub confirm_extra_payment: Option<bool>,
    /// Set after the user accepts the GST-charge popup (Transporter pays GST).
    #[serde(rename = "confirmGstPayment", default)]
    pub confirm_gst_payment: Option<bool>,
}

pub async fn update_bilty(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Path(id): Path<String>,
    Json(body): Json<UpdateBiltyRequest>,
) -> Result<Response, AppError> {
    let object_id =
        ObjectId::parse_str(&id).map_err(|_| AppError::internal("Failed to update bilty"))?;

    let collection = state.db.collection::<Bilty>("bilties");
    let mut bilty = collection
        .find_one(doc! { "_id": object_id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Bilty not found"))?;

    let same_tenant = bilty.tenant_id == current_user.tenant_id;
    let is_owner_or_manager = same_tenant
        && (bilty.created_by == current_user.id || can_manage_all_bilties(current_user.role));
    if !is_owner_or_manager {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    let is_expired = bilty
        .expires_at
        .map(|dt| is_past_deadline(Some(dt.to_chrono())))
        .unwrap_or(false);

    // Past midnight nobody but a superadmin can change a bilty. A superadmin's edit
    // keeps the expired version as a backup, the same as a printed-bilty edit below.
    if is_expired && current_user.role != Role::Superadmin {
        if bilty.status != Some(BiltyStatus::Expired) {
            collection
                .update_one(
                    doc! { "_id": object_id },
                    doc! { "$set": { "status": "expired" } },
                )
                .await?;
        }

        return Err(AppError::new(
            StatusCode::GONE,
            "Bilty expired. No changes are allowed after midnight.",
        ));
    }

    // Once printed, only a superadmin may change it.
    if bilty.printed_at.is_some() && current_user.role != Role::Superadmin {
        return Err(AppError::new(
            StatusCode::FORBIDDEN,
            "This bilty has been printed and can only be changed by a super admin.",
        ));
    }

    let is_owner = bilty.created_by == current_user.id;
    let raw_form_data = body.form_data.clone().unwrap_or(Value::Null);
    let source_is_object = raw_form_data.is_object();

    let mut next_form_data = Document::new();
    if source_is_object {
        for &field in BILTY_FORM_FIELDS {
            if let Some(value) = extract_form_field(&raw_form_data, field)? {
                next_form_data.insert(field, value);
            }
        }
    }

    // Lorry number and GSTINs are always stored in capitals.
    for field in ["lorryNo", "consignorGstin", "consigneeGstin"] {
        if let Ok(value) = next_form_data.get_str(field) {
            let upper = value.to_uppercase();
            next_form_data.insert(field, upper);
        }
    }

    next_form_data.insert(
        "consignmentNo",
        bilty.consignment_no.map(|n| n.to_string()).unwrap_or_default(),
    );

    let gst_paid_by = raw_form_data
        .get("gstPaidBy")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("Consignor");
    next_form_data.insert("gstPaidBy", gst_paid_by);

    let basis_of_booking = raw_form_data
        .get("basisOfBooking")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("To Pay");
    next_form_data.insert("basisOfBooking", basis_of_booking);

    // Freight is editable. If the form left it empty, fall back to the
    // freight the owner paid for at the payment step.
    if is_owner && parse_amount(next_form_data.get_str("freight").ok()) <= 0.0 {
        if let Some(freight_amount) = current_user.bilty_access_freight_amount {
            next_form_data.insert("freight", format_js_number(freight_amount));
        }
    }

    // Tier adjustment: compare the fee for the new freight against the fee
    // originally paid for this bilty. Mirrors generate.rs's own exemption
    // rule (any tenant user, or an AHM admin/superadmin marked exempt) -
    // without this, every tenant user would be wrongly asked to "pay extra"
    // the moment their freight crossed into a higher pricing tier, even
    // though tenants never pay per-bilty at all.
    let is_payment_exempt = current_user.tenant_id.is_some() || current_user.payment_exempt;
    let freight_now = parse_amount(next_form_data.get_str("freight").ok());
    let mut new_adjustment = bilty.freight_adjustment;
    let mut new_extra_paid = bilty.extra_paid;
    if freight_now > 0.0 && !is_payment_exempt {
        let base_fee = bilty.payment_amount.unwrap_or(DEFAULT_BILTY_ACCESS_AMOUNT);
        let adjustment = get_bilty_access_amount(freight_now) - base_fee;
        let already_paid = bilty.extra_paid.unwrap_or(0.0);

        if adjustment > already_paid {
            let extra_due = adjustment - already_paid;
            if is_owner {
                if body.confirm_extra_payment != Some(true) {
                    return Ok((
                        StatusCode::PAYMENT_REQUIRED,
                        Json(json!({
                            "error": format!("Changing freight to \u{20b9}{} moves this bilty to a higher tier. Pay \u{20b9}{} extra to continue.", format_amount(freight_now), format_amount(extra_due)),
                            "code": "EXTRA_PAYMENT_REQUIRED",
                            "extraDue": extra_due,
                            "newFee": get_bilty_access_amount(freight_now),
                            "paidFee": base_fee,
                        })),
                    )
                        .into_response());
                }
                new_extra_paid = Some(adjustment);
            } else {
                // A superadmin editing someone else's bilty waives the charge.
                new_extra_paid = Some(adjustment);
            }
        }
        new_adjustment = Some(adjustment);
    }
    bilty.freight_adjustment = new_adjustment;
    bilty.extra_paid = new_extra_paid;

    // GST charge: when the Transporter pays the GST, the user pays 5% of the
    // freight. More freight -> pay the difference; less freight (or another GST
    // payer) -> the difference is credited toward their next payments.
    let transporter_pays_gst = next_form_data.get_str("gstPaidBy").ok() == Some("Transporter");
    if transporter_pays_gst && freight_now <= 0.0 && is_owner {
        return Err(bad_request("Enter the freight amount before choosing Transporter as the GST payer"));
    }
    let gst_required = if transporter_pays_gst { round2(freight_now * GST_CHARGE_RATE) } else { 0.0 };
    let gst_paid = bilty.gst_charge_paid.unwrap_or(0.0);
    let user_credit = current_user.credit_balance.unwrap_or(0.0);
    let mut credit_delta = 0.0_f64; // + credited back, - credit used
    let mut gst_credited = 0.0_f64;
    if gst_required > gst_paid + 0.004 {
        let due = round2(gst_required - gst_paid);
        if is_owner && !is_payment_exempt {
            let credit_used = round2(user_credit.min(due).max(0.0));
            if body.confirm_gst_payment != Some(true) {
                return Ok((
                    StatusCode::PAYMENT_REQUIRED,
                    Json(json!({
                        "error": format!("GST paid by Transporter: pay \u{20b9}{} (5% of freight \u{20b9}{}).", format_amount(due), format_amount(freight_now)),
                        "code": "GST_PAYMENT_REQUIRED",
                        "freight": freight_now,
                        "gstRequired": gst_required,
                        "gstPaid": gst_paid,
                        "gstDue": due,
                        "creditUsed": credit_used,
                        "cashDue": round2(due - credit_used),
                    })),
                )
                    .into_response());
            }
            credit_delta = -credit_used;
        }
        bilty.gst_charge_paid = Some(gst_required);
    } else if gst_required < gst_paid - 0.004 {
        if is_owner && !is_payment_exempt {
            gst_credited = round2(gst_paid - gst_required);
            credit_delta = gst_credited;
        }
        bilty.gst_charge_paid = Some(gst_required);
    }

    let grand_total = parse_amount(next_form_data.get_str("freight").ok())
        + parse_amount(next_form_data.get_str("labour").ok())
        + parse_amount(next_form_data.get_str("gstCharges").ok())
        + parse_amount(next_form_data.get_str("biltyCharges").ok())
        + parse_amount(next_form_data.get_str("kanta").ok());
    next_form_data.insert("grandTotal", format_amount(grand_total));
    next_form_data.insert(
        "balanceAmt",
        format_amount(grand_total - parse_amount(next_form_data.get_str("advance").ok())),
    );

    // A superadmin changing a printed or expired bilty: keep the previous version as a
    // backup (never returned by the normal bilty endpoints).
    if (bilty.printed_at.is_some() || is_expired) && bilty.form_data != next_form_data {
        state
            .db
            .collection::<Document>("biltyrevisions")
            .insert_one(doc! {
                "biltyId": bilty.id,
                "formData": bilty.form_data.clone(),
                "freightAdjustment": bilty.freight_adjustment,
                "replacedAt": BsonDateTime::now(),
                "changedBy": current_user.id,
                "changedByName": current_user.name.clone(),
            })
            .await?;
    }

    bilty.form_data = next_form_data;
    bilty.status = Some(if is_expired {
        BiltyStatus::Expired
    } else {
        BiltyStatus::Draft
    });

    // Credit first, then the bilty; if saving the bilty fails, hand the credit back.
    if credit_delta.abs() > 0.004 {
        apply_credit(&state.db, current_user.id, credit_delta).await?;
    }
    if let Err(err) = collection.replace_one(doc! { "_id": object_id }, &bilty).await {
        if credit_delta.abs() > 0.004 {
            let _ = apply_credit(&state.db, current_user.id, -credit_delta).await;
        }
        return Err(err.into());
    }

    // Best-effort: whatever consignor/consignee/packing/delivery text was
    // typed gets added to the saving user's suggestion lists if it isn't
    // there already. Never blocks or fails the bilty save itself.
    {
        use crate::models::contact::ContactKind;
        let entries = [
            (ContactKind::Consignor, "consignorAddress", Some("consignorGstin")),
            (ContactKind::Consignee, "consigneeAddress", Some("consigneeGstin")),
            (ContactKind::Packing, "methodOfPacking", None),
            (ContactKind::Delivery, "deliveryAddress", None),
        ];
        for (kind, field, gstin_field) in entries {
            if let Ok(value) = bilty.form_data.get_str(field) {
                let gstin = gstin_field.and_then(|f| bilty.form_data.get_str(f).ok());
                if let Err(err) = crate::handlers::contacts::auto_save_contact(
                    &state.db,
                    &current_user,
                    kind,
                    value,
                    gstin,
                )
                .await
                {
                    tracing::warn!(error = %err, field, "failed to auto-save suggestion");
                }
            }
        }
    }

    let saved = collection
        .find_one(doc! { "_id": object_id })
        .await?
        .ok_or_else(|| AppError::internal("Failed to update bilty"))?;

    let credit_balance = state
        .db
        .collection::<Document>("users")
        .find_one(doc! { "_id": current_user.id })
        .projection(doc! { "creditBalance": 1 })
        .await?
        .and_then(|u| u.get_f64("creditBalance").ok())
        .unwrap_or(0.0);

    Ok(Json(json!({
        "message": "Bilty updated successfully",
        "bilty": build_bilty_response(&state, &saved).await,
        "gstCredited": gst_credited,
        "creditBalance": credit_balance,
    }))
    .into_response())
}
