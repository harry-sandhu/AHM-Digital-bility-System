use crate::{
    error::AppError,
    middleware::auth::require_role,
    models::{
        tenant::{
            sanitize_letterhead_template, sanitize_tenant, LetterheadTemplate, Tenant,
            TenantLetterhead,
        },
        user::{sanitize_user, Role, User, UserRecord},
    },
    state::AppState,
    utils::{
        cashfree,
        phone::{is_phone_length_valid, normalize_phone},
        token::sign_token,
    },
};
use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use futures_util::TryStreamExt;
use mongodb::bson::{doc, oid::ObjectId, DateTime as BsonDateTime, Document};
use serde::Deserialize;
use serde_json::json;
use std::sync::Arc;

fn bad_request(message: impl Into<String>) -> AppError {
    AppError::new(StatusCode::BAD_REQUEST, message)
}

/// Random 32-char hex token for a tenant invite link — deliberately not an
/// ObjectId (timestamp + counter, not secret-grade) and not dependent on
/// any crypto-RNG feature beyond what `rand` already gives us.
fn random_invite_token() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; 20];
    rand::rng().fill_bytes(&mut bytes);
    hex::encode(bytes)
}

fn is_platform_owner(user: &UserRecord) -> bool {
    user.role == Role::Superadmin && user.tenant_id.is_none()
}

#[derive(Debug, Deserialize)]
pub struct LetterheadInput {
    #[serde(rename = "companyName")]
    pub company_name: String,
    pub address: String,
    #[serde(rename = "phoneNumbers")]
    pub phone_numbers: String,
    pub gstin: String,
    pub pan: String,
    pub email: String,
    #[serde(rename = "bankAccountNo")]
    pub bank_account_no: String,
    #[serde(rename = "bankIfsc")]
    pub bank_ifsc: String,
    #[serde(rename = "bankBranch")]
    pub bank_branch: String,
}

impl From<LetterheadInput> for TenantLetterhead {
    fn from(value: LetterheadInput) -> Self {
        TenantLetterhead {
            company_name: value.company_name.trim().to_string(),
            address: value.address.trim().to_string(),
            phone_numbers: value.phone_numbers.trim().to_string(),
            gstin: value.gstin.trim().to_uppercase(),
            pan: value.pan.trim().to_uppercase(),
            email: value.email.trim().to_string(),
            bank_account_no: value.bank_account_no.trim().to_string(),
            bank_ifsc: value.bank_ifsc.trim().to_uppercase(),
            bank_branch: value.bank_branch.trim().to_string(),
        }
    }
}

const VALID_FORMATS: [&str; 2] = ["ahm", "kgn"];

#[derive(Debug, Deserialize)]
pub struct CreateTenantRequest {
    pub name: String,
    pub slug: String,
    #[serde(rename = "monthlyFee")]
    pub monthly_fee: Option<f64>,
    pub letterhead: LetterheadInput,
    /// Which printed bilty layout this tenant uses. Defaults to "ahm" (the
    /// original layout) when omitted.
    pub format: Option<String>,
}

/// POST /api/tenants — platform-owner only. Creates a tenant and its
/// one-time invite link; the recipient sets their own password via
/// `accept_invite` below.
pub async fn create_tenant(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Json(body): Json<CreateTenantRequest>,
) -> Result<impl IntoResponse, AppError> {
    if !is_platform_owner(&current_user) {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    let name = body.name.trim().to_string();
    let slug = body.slug.trim().to_uppercase();
    if name.is_empty() {
        return Err(bad_request("Tenant name is required"));
    }
    if slug.is_empty() || !slug.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(bad_request("Slug must be non-empty and alphanumeric"));
    }

    let format = body.format.unwrap_or_else(|| "ahm".to_string());
    if !VALID_FORMATS.contains(&format.as_str()) {
        return Err(bad_request("Unknown bilty format"));
    }

    let tenants = state.db.collection::<Tenant>("tenants");
    if tenants.find_one(doc! { "slug": &slug }).await?.is_some() {
        return Err(bad_request("A tenant with that slug already exists"));
    }

    let tenant = Tenant {
        id: ObjectId::new(),
        name,
        slug,
        invite_token: random_invite_token(),
        invite_used: false,
        owner_user_id: None,
        monthly_fee: body.monthly_fee.unwrap_or(1000.0),
        trial_ends_at: None,
        subscription_paid_until: None,
        letterhead: body.letterhead.into(),
        format,
        created_at: Some(BsonDateTime::now()),
    };
    tenants.insert_one(&tenant).await?;

    let invite_url = format!("{}/tenant-invite/{}", state.frontend_url, tenant.invite_token);

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "tenant": sanitize_tenant(&tenant),
            "inviteUrl": invite_url,
        })),
    ))
}

#[derive(Debug, Deserialize)]
pub struct CreateLetterheadTemplateRequest {
    pub name: String,
    pub letterhead: LetterheadInput,
}

/// POST /api/tenants/templates — platform-owner only. Saves a named
/// letterhead (e.g. a transporter already onboarded once) for reuse when
/// creating future tenants, instead of retyping the same details.
pub async fn create_letterhead_template(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Json(body): Json<CreateLetterheadTemplateRequest>,
) -> Result<impl IntoResponse, AppError> {
    if !is_platform_owner(&current_user) {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    let name = body.name.trim().to_string();
    if name.is_empty() {
        return Err(bad_request("Template name is required"));
    }

    let template = LetterheadTemplate {
        id: ObjectId::new(),
        name,
        letterhead: body.letterhead.into(),
        created_at: Some(BsonDateTime::now()),
    };
    state
        .db
        .collection::<LetterheadTemplate>("letterhead_templates")
        .insert_one(&template)
        .await?;

    Ok((StatusCode::CREATED, Json(sanitize_letterhead_template(&template))))
}

/// GET /api/tenants/templates — platform-owner only.
pub async fn list_letterhead_templates(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
) -> Result<impl IntoResponse, AppError> {
    if !is_platform_owner(&current_user) {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    let cursor = state
        .db
        .collection::<LetterheadTemplate>("letterhead_templates")
        .find(doc! {})
        .sort(doc! { "createdAt": -1 })
        .await?;
    let templates: Vec<LetterheadTemplate> = cursor.try_collect().await?;

    Ok(Json(
        templates.iter().map(sanitize_letterhead_template).collect::<Vec<_>>(),
    ))
}

/// DELETE /api/tenants/templates/:id — platform-owner only.
pub async fn delete_letterhead_template(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    if !is_platform_owner(&current_user) {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    let object_id = ObjectId::parse_str(&id).map_err(|_| bad_request("Invalid template id"))?;
    state
        .db
        .collection::<LetterheadTemplate>("letterhead_templates")
        .delete_one(doc! { "_id": object_id })
        .await?;

    Ok(StatusCode::NO_CONTENT)
}

/// DELETE /api/tenants/:id — platform-owner only. Permanently removes the
/// tenant and every record scoped to it: users, bilties, contacts, groups,
/// number ranges, quarantined deleted numbers, and its bilty-number counter
/// (keyed by slug, not tenant id). There is no undo once this runs — the
/// frontend makes the caller type the tenant's slug back to confirm.
pub async fn delete_tenant(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    if !is_platform_owner(&current_user) {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    let object_id = ObjectId::parse_str(&id).map_err(|_| bad_request("Invalid tenant id"))?;
    let tenants = state.db.collection::<Tenant>("tenants");
    let tenant = tenants
        .find_one(doc! { "_id": object_id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Tenant not found"))?;

    for collection in ["users", "bilties", "contacts", "groups", "numberranges", "deletednumbers"] {
        state
            .db
            .collection::<Document>(collection)
            .delete_many(doc! { "tenantId": object_id })
            .await?;
    }
    // Counters are keyed "{slug}-{year}" (see generate_bilty), so match by
    // prefix rather than an exact slug equality.
    state
        .db
        .collection::<Document>("biltycounters")
        .delete_many(doc! { "prefix": { "$regex": format!("^{}-", regex::escape(&tenant.slug)) } })
        .await?;
    tenants.delete_one(doc! { "_id": object_id }).await?;

    Ok(StatusCode::NO_CONTENT)
}

/// GET /api/tenants — platform-owner only. List every tenant with its
/// invite URL and payment status.
pub async fn list_tenants(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
) -> Result<impl IntoResponse, AppError> {
    if !is_platform_owner(&current_user) {
        return Err(AppError::new(StatusCode::FORBIDDEN, "Access denied"));
    }

    let cursor = state
        .db
        .collection::<Tenant>("tenants")
        .find(doc! {})
        .sort(doc! { "createdAt": -1 })
        .await?;
    let tenants: Vec<Tenant> = cursor.try_collect().await?;

    let rows: Vec<_> = tenants
        .iter()
        .map(|t| {
            let mut value = serde_json::to_value(sanitize_tenant(t)).unwrap_or_default();
            value["inviteUrl"] = json!(format!("{}/tenant-invite/{}", state.frontend_url, t.invite_token));
            value
        })
        .collect();

    Ok(Json(rows))
}

/// GET /api/tenants/invite/:token — public. Lets the invite page show the
/// tenant's name before asking the recipient to set a password.
pub async fn get_invite(
    State(state): State<Arc<AppState>>,
    Path(token): Path<String>,
) -> Result<impl IntoResponse, AppError> {
    let tenant = state
        .db
        .collection::<Tenant>("tenants")
        .find_one(doc! { "inviteToken": &token })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Invite not found"))?;

    if tenant.invite_used {
        return Err(AppError::new(StatusCode::GONE, "This invite has already been used"));
    }

    Ok(Json(json!({ "tenantName": tenant.name })))
}

#[derive(Debug, Deserialize)]
pub struct AcceptInviteRequest {
    pub name: String,
    pub phone: String,
    pub password: String,
}

/// POST /api/tenants/invite/:token/accept — public. Creates the tenant's
/// own superadmin account and starts their 7-day trial.
pub async fn accept_invite(
    State(state): State<Arc<AppState>>,
    Path(token): Path<String>,
    Json(body): Json<AcceptInviteRequest>,
) -> Result<impl IntoResponse, AppError> {
    let tenants = state.db.collection::<Tenant>("tenants");
    let tenant = tenants
        .find_one(doc! { "inviteToken": &token })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Invite not found"))?;

    if tenant.invite_used {
        return Err(AppError::new(StatusCode::GONE, "This invite has already been used"));
    }

    let name = body.name.trim().to_string();
    let normalized_phone = normalize_phone(&body.phone);
    if name.is_empty() || normalized_phone.is_empty() || body.password.is_empty() {
        return Err(bad_request("Name, phone and password are required"));
    }
    if body.password.len() < 6 {
        return Err(bad_request("Password must be at least 6 characters"));
    }
    if !is_phone_length_valid(&normalized_phone) {
        return Err(bad_request("Phone number must contain 10 to 15 digits"));
    }

    let users = state.db.collection::<User>("users");
    if users.find_one(doc! { "phone": &normalized_phone }).await?.is_some() {
        return Err(bad_request("Phone already exists"));
    }

    let hashed_password =
        bcrypt::hash(&body.password, 10).map_err(|_| AppError::internal("Failed to accept invite"))?;

    let now = BsonDateTime::now();
    let user = User {
        id: ObjectId::new(),
        name,
        phone: normalized_phone,
        password: hashed_password,
        role: Role::Superadmin,
        is_active: true,
        bilty_access_paid_at: None,
        bilty_access_expires_at: None,
        bilty_access_amount: Some(0.0),
        bilty_access_freight_amount: None,
        credit_balance: None,
        group_id: None,
        payment_exempt: false,
        payment_exempt_visible: true,
        created_at: Some(now),
        tenant_id: Some(tenant.id),
    };
    users.insert_one(&user).await.map_err(|_| AppError::internal("Failed to accept invite"))?;

    let trial_ends_at = BsonDateTime::from_chrono(now.to_chrono() + chrono::Duration::days(7));
    tenants
        .update_one(
            doc! { "_id": tenant.id },
            doc! { "$set": {
                "inviteUsed": true,
                "ownerUserId": user.id,
                "trialEndsAt": trial_ends_at,
            } },
        )
        .await?;

    let token = sign_token(&user.id.to_hex(), &state.jwt_secret)
        .map_err(|_| AppError::internal("Failed to accept invite"))?;

    let mut public_user = sanitize_user(&user);
    public_user.tenant_letterhead = Some(tenant.letterhead.clone());
    public_user.tenant_format = Some(tenant.format.clone());

    Ok(Json(json!({
        "token": token,
        "user": public_user,
    })))
}

/// GET /api/tenants/subscription/status — any authenticated tenant user.
pub async fn subscription_status(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
) -> Result<impl IntoResponse, AppError> {
    let Some(tenant_id) = current_user.tenant_id else {
        return Err(bad_request("This account has no subscription"));
    };
    let tenant = state
        .db
        .collection::<Tenant>("tenants")
        .find_one(doc! { "_id": tenant_id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Tenant not found"))?;

    Ok(Json(sanitize_tenant(&tenant)))
}

/// POST /api/tenants/subscription/pay-link — tenant superadmin only.
/// Creates a fresh Cashfree payment link for this tenant's monthly fee.
pub async fn create_subscription_pay_link(
    State(state): State<Arc<AppState>>,
    current_user: UserRecord,
) -> Result<impl IntoResponse, AppError> {
    require_role(&current_user, &[Role::Superadmin])?;
    let Some(tenant_id) = current_user.tenant_id else {
        return Err(bad_request("The platform account has no subscription"));
    };

    let config = state
        .cashfree
        .as_ref()
        .ok_or_else(|| AppError::internal("Payments are not configured yet. Contact support."))?;

    let tenant = state
        .db
        .collection::<Tenant>("tenants")
        .find_one(doc! { "_id": tenant_id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Tenant not found"))?;

    let link_id = format!(
        "sub-{}-{}",
        tenant.id.to_hex(),
        chrono::Utc::now().timestamp_millis()
    );
    let return_url = format!("{}/subscription-locked?paid=1", state.frontend_url);

    let link = cashfree::create_payment_link(
        config,
        &link_id,
        tenant.monthly_fee,
        &current_user.phone,
        &current_user.name,
        &return_url,
    )
    .await
    .map_err(|err| {
        tracing::error!(error = %err, "cashfree payment link creation failed");
        AppError::internal("Failed to create payment link. Please try again.")
    })?;

    Ok(Json(json!({ "paymentLinkUrl": link.link_url, "linkId": link.link_id })))
}

/// POST /api/payments/cashfree/webhook — public, signature-verified. Not
/// behind the `UserRecord` extractor at all; Cashfree has no JWT.
pub async fn cashfree_webhook(
    State(state): State<Arc<AppState>>,
    headers: axum::http::HeaderMap,
    body: axum::body::Bytes,
) -> Result<impl IntoResponse, AppError> {
    let config = state
        .cashfree
        .as_ref()
        .ok_or_else(|| AppError::internal("Payments are not configured"))?;

    let signature = headers
        .get("x-webhook-signature")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::new(StatusCode::BAD_REQUEST, "Missing signature"))?;
    let timestamp = headers
        .get("x-webhook-timestamp")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::new(StatusCode::BAD_REQUEST, "Missing timestamp"))?;

    if !cashfree::verify_webhook_signature(&config.secret_key, timestamp, &body, signature) {
        return Err(AppError::new(StatusCode::UNAUTHORIZED, "Invalid signature"));
    }

    let payload: serde_json::Value = serde_json::from_slice(&body)
        .map_err(|_| AppError::new(StatusCode::BAD_REQUEST, "Invalid payload"))?;

    let event_type = payload.get("type").and_then(|v| v.as_str()).unwrap_or_default();
    let link_id = payload
        .get("data")
        .and_then(|d| d.get("link_id"))
        .and_then(|v| v.as_str())
        .unwrap_or_default();

    if event_type != "PAYMENT_LINK_EVENT" || !link_id.starts_with("sub-") {
        return Ok(Json(json!({ "message": "Ignored" })));
    }

    let link_status = payload
        .get("data")
        .and_then(|d| d.get("link_status"))
        .and_then(|v| v.as_str())
        .unwrap_or_default();
    if link_status != "PAID" {
        return Ok(Json(json!({ "message": "Ignored (not paid)" })));
    }

    let Some(tenant_hex) = link_id.strip_prefix("sub-").and_then(|rest| rest.split('-').next()) else {
        return Ok(Json(json!({ "message": "Ignored (bad link id)" })));
    };
    let Ok(tenant_id) = ObjectId::parse_str(tenant_hex) else {
        return Ok(Json(json!({ "message": "Ignored (bad tenant id)" })));
    };

    let tenants = state.db.collection::<Tenant>("tenants");
    let tenant = tenants
        .find_one(doc! { "_id": tenant_id })
        .await?
        .ok_or_else(|| AppError::new(StatusCode::NOT_FOUND, "Tenant not found"))?;

    let now = chrono::Utc::now();
    let base = match tenant.subscription_paid_until {
        Some(existing) if existing.to_chrono() > now => existing.to_chrono(),
        _ => now,
    };
    let new_paid_until = BsonDateTime::from_chrono(base + chrono::Duration::days(30));

    tenants
        .update_one(
            doc! { "_id": tenant_id },
            doc! { "$set": { "subscriptionPaidUntil": new_paid_until } },
        )
        .await?;

    tracing::info!(tenant = %tenant_id, "tenant subscription payment recorded");
    Ok(Json(json!({ "message": "Recorded" })))
}
