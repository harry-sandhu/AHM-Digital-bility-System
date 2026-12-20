use crate::utils::{ocr::OcrPool, ocr_service::OcrServiceClient};
use mongodb::Database;
use pdfium_render::prelude::Pdfium;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    pub db: Database,
    pub jwt_secret: String,
    pub allowed_origins: Vec<String>,
    pub ocr_pool: Arc<OcrPool>,
    /// `None` when pdfium couldn't be loaded at startup — PDF bill-scans
    /// degrade gracefully (a clear error) rather than the whole server
    /// refusing to boot just because PDF support is unavailable; image
    /// uploads are unaffected either way.
    pub pdfium: Option<Arc<Pdfium>>,
    /// Local invoice-reading OCR service; `None` = use the built-in Tesseract path only.
    pub ocr_service: Option<OcrServiceClient>,
    pub frontend_url: String,
    /// `None` when CASHFREE_APP_ID/CASHFREE_SECRET_KEY aren't set — tenant
    /// subscription payment links can't be created until they are, but
    /// everything else (including the AHM account) is unaffected.
    pub cashfree: Option<crate::utils::cashfree::CashfreeConfig>,
}
