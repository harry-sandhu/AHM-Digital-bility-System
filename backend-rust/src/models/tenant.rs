use mongodb::bson::{oid::ObjectId, DateTime as BsonDateTime};
use serde::{Deserialize, Serialize};

fn default_monthly_fee() -> f64 {
    1000.0
}

fn default_format() -> String {
    "ahm".to_string()
}

/// Company letterhead printed on a tenant's bilties, replacing the
/// hardcoded AHM Transport Service block in BiltyDocument. Entered by the
/// platform owner when the tenant is created — not a tenant self-service
/// setting.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantLetterhead {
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

/// One transport company sold the platform. Their own superadmin (a
/// `User` with `tenantId: Some(tenant._id)`) manages everything under it —
/// admins, number ranges, contacts, groups, bilties — exactly like the
/// platform's own (tenant-less) AHM account, minus the per-bilty payment
/// gate, plus this recurring subscription.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tenant {
    #[serde(rename = "_id")]
    pub id: ObjectId,
    pub name: String,
    /// Short code: used as the bilty-number prefix (instead of "AHM") and
    /// in the invite URL. Must be unique, uppercase, alphanumeric.
    pub slug: String,
    /// Opaque random secret for the one-time invite link — never an
    /// ObjectId, which is guessable (timestamp + counter).
    #[serde(rename = "inviteToken")]
    pub invite_token: String,
    #[serde(rename = "inviteUsed", default)]
    pub invite_used: bool,
    #[serde(rename = "ownerUserId", default)]
    pub owner_user_id: Option<ObjectId>,
    #[serde(rename = "monthlyFee", default = "default_monthly_fee")]
    pub monthly_fee: f64,
    /// Set once the invite is accepted: accepted_at + 7 days.
    #[serde(rename = "trialEndsAt", default)]
    pub trial_ends_at: Option<BsonDateTime>,
    /// `None` until the first successful payment; extended by 30 days on
    /// each subsequent one.
    #[serde(rename = "subscriptionPaidUntil", default)]
    pub subscription_paid_until: Option<BsonDateTime>,
    pub letterhead: TenantLetterhead,
    /// Which printed bilty layout this tenant's bilties use. The data-entry
    /// form is the same for every tenant regardless of format - only the
    /// printed page's field positions/labels differ. "ahm" = the original
    /// hardcoded AHM layout; "kgn" = the K.G.N. Transport Company layout.
    #[serde(default = "default_format")]
    pub format: String,
    #[serde(rename = "createdAt", default)]
    pub created_at: Option<BsonDateTime>,
}

impl Tenant {
    /// Whole-tenant lockout: everyone under this tenant is blocked once the
    /// trial has ended and no payment currently covers "now". Before the
    /// invite is even accepted (`trial_ends_at` is `None`) nothing is
    /// locked yet — there's no user to lock out.
    pub fn is_locked(&self, now: BsonDateTime) -> bool {
        let Some(trial_ends_at) = self.trial_ends_at else {
            return false;
        };
        if now < trial_ends_at {
            return false;
        }
        match self.subscription_paid_until {
            Some(paid_until) => now >= paid_until,
            None => true,
        }
    }
}

/// A saved, named letterhead the platform owner can reuse across tenants
/// (e.g. a transporter they already onboarded once) instead of retyping the
/// same company details every time a new tenant is created.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LetterheadTemplate {
    #[serde(rename = "_id")]
    pub id: ObjectId,
    pub name: String,
    pub letterhead: TenantLetterhead,
    #[serde(rename = "createdAt", default)]
    pub created_at: Option<BsonDateTime>,
}

#[derive(Debug, Serialize)]
pub struct PublicLetterheadTemplate {
    pub id: String,
    pub name: String,
    pub letterhead: TenantLetterhead,
}

pub fn sanitize_letterhead_template(template: &LetterheadTemplate) -> PublicLetterheadTemplate {
    PublicLetterheadTemplate {
        id: template.id.to_hex(),
        name: template.name.clone(),
        letterhead: template.letterhead.clone(),
    }
}

#[derive(Debug, Serialize)]
pub struct PublicTenant {
    pub id: String,
    pub name: String,
    pub slug: String,
    #[serde(rename = "inviteToken")]
    pub invite_token: String,
    #[serde(rename = "inviteUsed")]
    pub invite_used: bool,
    #[serde(rename = "monthlyFee")]
    pub monthly_fee: f64,
    #[serde(rename = "trialEndsAt")]
    pub trial_ends_at: Option<String>,
    #[serde(rename = "subscriptionPaidUntil")]
    pub subscription_paid_until: Option<String>,
    pub locked: bool,
    pub format: String,
}

fn to_iso(value: Option<BsonDateTime>) -> Option<String> {
    value.map(|dt| dt.to_chrono().format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string())
}

pub fn sanitize_tenant(tenant: &Tenant) -> PublicTenant {
    let now = BsonDateTime::now();
    PublicTenant {
        id: tenant.id.to_hex(),
        name: tenant.name.clone(),
        slug: tenant.slug.clone(),
        invite_token: tenant.invite_token.clone(),
        invite_used: tenant.invite_used,
        monthly_fee: tenant.monthly_fee,
        trial_ends_at: to_iso(tenant.trial_ends_at),
        subscription_paid_until: to_iso(tenant.subscription_paid_until),
        locked: tenant.is_locked(now),
        format: tenant.format.clone(),
    }
}
