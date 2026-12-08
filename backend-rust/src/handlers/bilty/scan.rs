use super::*;

const ALLOWED_BILL_MIME_TYPES: &[&str] = &["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_BILL_UPLOAD_BYTES: usize = 10 * 1024 * 1024;

/// `extractBillData` (backend/src/controllers/biltyController.ts). One
/// deliberate fix over the Node version: invalid-file-type and too-large
/// uploads return 400 here, not Node's accidental 500 (multer's own errors
/// there fall through to the generic catch-all handler, which defaults to
/// 500 — a gap flagged in the earlier audit).
pub async fn extract_bill_data(
    State(state): State<Arc<AppState>>,
    _current_user: UserRecord,
    mut multipart: Multipart,
) -> Result<impl IntoResponse, AppError> {
    let mut file_bytes: Option<Vec<u8>> = None;
    let mut content_type: Option<String> = None;

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|_| bad_request("Invalid upload"))?
    {
        if field.name() == Some("bill") {
            content_type = field.content_type().map(|s| s.to_string());
            let bytes = field.bytes().await.map_err(|_| bad_request("Invalid upload"))?;
            file_bytes = Some(bytes.to_vec());
            break;
        }
    }

    let bytes = file_bytes.ok_or_else(|| bad_request("No bill file uploaded"))?;
    let content_type = content_type.unwrap_or_default();

    if !ALLOWED_BILL_MIME_TYPES.contains(&content_type.as_str()) {
        return Err(bad_request("Only JPEG, PNG, WEBP images or PDF files are allowed"));
    }

    if bytes.len() > MAX_BILL_UPLOAD_BYTES {
        return Err(bad_request("File is too large (10MB maximum)"));
    }

    // Preferred path for photos and PDFs: the local OCR service reads the invoice
    // by position (digital PDFs are read from their text layer, no OCR). Any
    // failure falls through to the built-in path below.
    {
        if let Some(service) = state.ocr_service.as_ref() {
            match service.extract(bytes.clone(), &content_type).await {
                Ok(result) => {
                    // Only forward known form fields with sane string values.
                    let fields: serde_json::Map<String, Value> = result
                        .fields
                        .into_iter()
                        .filter(|(key, value)| {
                            BILTY_FORM_FIELDS.contains(&key.as_str())
                                && value.as_str().map(|s| s.chars().count() <= MAX_FORM_FIELD_LEN).unwrap_or(false)
                        })
                        .collect();

                    if !result.retake.is_empty() {
                        return Ok(Json(json!({
                            "message": format!(
                                "Couldn't read this photo reliably: {}. Please retake it \u{2014} hold the camera steady, fill the frame with the page and use good light.",
                                result.retake.join(", ")
                            ),
                            "extractedFields": {},
                            "retake": result.retake,
                            "warnings": [],
                            "verified": [],
                            "rawText": "",
                        })));
                    }

                    let message = if fields.is_empty() {
                        "Couldn't confidently read any fields from this bill. Please fill the form manually.".to_string()
                    } else if result.verified.is_empty() {
                        format!(
                            "Read {} fields from the invoice. Please check every field before saving.",
                            fields.len()
                        )
                    } else {
                        format!(
                            "Read {} fields from the invoice; {} confirmed against its QR code. Please check the rest before saving.",
                            fields.len(),
                            result.verified.len()
                        )
                    };

                    return Ok(Json(json!({
                        "message": message,
                        "extractedFields": fields,
                        "warnings": result.warnings,
                        "verified": result.verified,
                        "rawText": result.raw_text,
                        "engine": result.engine,
                        "ocrMs": result.ms,
                    })));
                }
                Err(err) => {
                    tracing::warn!(error = %err, "OCR service failed; falling back to built-in OCR");
                }
            }
        }
    }

    let raw_text = if content_type == "application/pdf" {
        let pdfium = state
            .pdfium
            .as_deref()
            .ok_or_else(|| AppError::internal("PDF bill scanning is not available on this server"))?;
        extract_text_from_pdf(pdfium, &state.ocr_pool, bytes).await?
    } else {
        state.ocr_pool.ocr_image_bytes(&bytes).await?
    };

    let extracted_fields = extract_bill_fields(&raw_text);
    let message = if extracted_fields.is_empty() {
        "Couldn't confidently read any fields from this bill. Please fill the form manually."
    } else {
        "Extracted what we could find on the bill. Please review every field before saving."
    };

    Ok(Json(json!({
        "message": message,
        "extractedFields": extracted_fields,
        "rawText": raw_text,
    })))
}
