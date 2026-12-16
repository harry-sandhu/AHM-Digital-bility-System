use hmac::{Hmac, Mac};
use serde::Deserialize;
use sha2::Sha256;

/// Cashfree config, read from env the same way JWT_SECRET/MONGO_URI are —
/// never logged, never committed. `base_url` is the sandbox or production
/// Payment Links API host depending on `CASHFREE_ENV`.
#[derive(Clone)]
pub struct CashfreeConfig {
    pub app_id: String,
    pub secret_key: String,
    pub base_url: String,
}

impl CashfreeConfig {
    pub fn from_env() -> Option<Self> {
        let app_id = std::env::var("CASHFREE_APP_ID").ok().filter(|v| !v.is_empty())?;
        let secret_key = std::env::var("CASHFREE_SECRET_KEY").ok().filter(|v| !v.is_empty())?;
        let is_production = std::env::var("CASHFREE_ENV")
            .map(|v| v.eq_ignore_ascii_case("production"))
            .unwrap_or(false);
        let base_url = if is_production {
            "https://api.cashfree.com/pg"
        } else {
            "https://sandbox.cashfree.com/pg"
        }
        .to_string();
        Some(Self { app_id, secret_key, base_url })
    }
}

pub struct CreatedPaymentLink {
    pub link_id: String,
    pub link_url: String,
}

/// Creates a Cashfree Payment Link for one tenant's subscription charge.
/// `link_id` must be unique per attempt — callers pass
/// `sub-{tenant_id}-{unix_ms}` so a retried payment doesn't collide with an
/// abandoned earlier link. Field names follow Cashfree's Payment Links API
/// (`POST /pg/links`) as of this writing — verify against their current
/// docs if Cashfree has since changed the v2 contract.
pub async fn create_payment_link(
    config: &CashfreeConfig,
    link_id: &str,
    amount: f64,
    customer_phone: &str,
    customer_name: &str,
    return_url: &str,
) -> anyhow::Result<CreatedPaymentLink> {
    let client = reqwest::Client::new();
    let body = serde_json::json!({
        "link_id": link_id,
        "link_amount": amount,
        "link_currency": "INR",
        "link_purpose": "Apnibilty subscription",
        "customer_details": {
            "customer_phone": customer_phone,
            "customer_name": customer_name,
        },
        "link_notify": { "send_sms": false, "send_email": false },
        "link_meta": { "return_url": return_url },
    });

    let response = client
        .post(format!("{}/links", config.base_url))
        .header("x-client-id", &config.app_id)
        .header("x-client-secret", &config.secret_key)
        .header("x-api-version", "2023-08-01")
        .json(&body)
        .send()
        .await?;

    if !response.status().is_success() {
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        anyhow::bail!("Cashfree payment link creation failed ({status}): {text}");
    }

    #[derive(Deserialize)]
    struct LinkResponse {
        link_id: String,
        link_url: String,
    }
    let parsed: LinkResponse = response.json().await?;
    Ok(CreatedPaymentLink { link_id: parsed.link_id, link_url: parsed.link_url })
}

/// Verifies a Cashfree webhook's HMAC-SHA256 signature:
/// `base64(HMAC_SHA256(secret_key, timestamp + raw_body))`, per Cashfree's
/// webhook signing scheme. Compares in constant time via `hmac`'s own
/// `verify_slice`.
pub fn verify_webhook_signature(
    secret_key: &str,
    timestamp: &str,
    raw_body: &[u8],
    signature_b64: &str,
) -> bool {
    let Ok(expected_bytes) = base64_decode(signature_b64) else {
        return false;
    };
    let Ok(mut mac) = Hmac::<Sha256>::new_from_slice(secret_key.as_bytes()) else {
        return false;
    };
    mac.update(timestamp.as_bytes());
    mac.update(raw_body);
    mac.verify_slice(&expected_bytes).is_ok()
}

/// Minimal base64 decode (standard alphabet, with padding) so this module
/// doesn't need a dedicated `base64` crate just for one call.
fn base64_decode(input: &str) -> Result<Vec<u8>, ()> {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut table = [255u8; 256];
    for (i, &c) in ALPHABET.iter().enumerate() {
        table[c as usize] = i as u8;
    }

    let input = input.trim_end_matches('=');
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buffer: u32 = 0;
    let mut bits = 0;
    for byte in input.bytes() {
        let value = table[byte as usize];
        if value == 255 {
            return Err(());
        }
        buffer = (buffer << 6) | value as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
        }
    }
    Ok(out)
}
