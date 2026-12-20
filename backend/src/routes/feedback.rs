use axum::{extract::State, Json};

use crate::app::AppState;
use crate::db;
use crate::engine::mule;
use crate::errors::{ApiError, AppJson};
use crate::schemas::{FeedbackOutcome, FeedbackRequest, OkResponse};
use crate::timeutil::now_iso;

pub async fn submit_feedback(
    State(state): State<AppState>,
    AppJson(req): AppJson<FeedbackRequest>,
) -> Result<Json<OkResponse>, ApiError> {
    let mut conn = db::connect(&state.config.db_path)
        .map_err(|e| ApiError::internal(format!("Database connect error: {e}")))?;

    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT user_id, payee_vpa FROM checks WHERE txn_id = ?1",
            rusqlite::params![req.txn_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();

    let Some((user_id, payee_vpa)) = row else {
        return Err(ApiError::not_found(
            "TXN_NOT_FOUND",
            format!("No payment check with id {}", req.txn_id),
        ));
    };

    let ts = now_iso();
    let tx = conn
        .transaction()
        .map_err(|e| ApiError::internal(format!("Transaction error: {e}")))?;

    tx.execute(
        "INSERT INTO feedback (txn_id, outcome, ts) VALUES (?1, ?2, ?3)",
        rusqlite::params![req.txn_id, req.outcome.as_str(), ts],
    )
    .map_err(|e| ApiError::internal(format!("Insert feedback error: {e}")))?;

    if req.outcome == FeedbackOutcome::Scam {
        tx.execute(
            "INSERT OR IGNORE INTO reports (payee_vpa, reporter_id, txn_id, ts) VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![payee_vpa, user_id, req.txn_id, ts],
        )
        .map_err(|e| ApiError::internal(format!("Insert report error: {e}")))?;
    }

    tx.commit()
        .map_err(|e| ApiError::internal(format!("Commit error: {e}")))?;

    if req.outcome == FeedbackOutcome::Scam {
        let _ = mule::recompute(&state.config.db_path, &payee_vpa);
    }

    Ok(Json(OkResponse::default()))
}
