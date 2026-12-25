use crate::{handlers::tenants as handlers, state::AppState};
use axum::{
    routing::{delete, get, post},
    Router,
};
use std::sync::Arc;

/// Mounted at /api/tenants. `invite/:token` and `invite/:token/accept` are
/// public (no `UserRecord` extractor involved) — everything else needs an
/// authenticated user, with the platform-owner-only checks inside each
/// handler (same style as every other router here).
pub fn router() -> Router<Arc<AppState>> {
    Router::new()
        .route("/", get(handlers::list_tenants).post(handlers::create_tenant))
        .route("/{id}", delete(handlers::delete_tenant))
        .route(
            "/templates",
            get(handlers::list_letterhead_templates).post(handlers::create_letterhead_template),
        )
        .route("/templates/{id}", delete(handlers::delete_letterhead_template))
        .route("/invite/{token}", get(handlers::get_invite))
        .route("/invite/{token}/accept", post(handlers::accept_invite))
        .route("/subscription/status", get(handlers::subscription_status))
        .route("/subscription/pay-link", post(handlers::create_subscription_pay_link))
}
