use axum::{
    extract::{Path, State},
    Json,
};

use crate::app::AppState;
use crate::db;
use crate::engine::scorer;
use crate::errors::{ApiError, AppJson};
use crate::schemas::{ActionRequest, CheckPaymentRequest, CheckPaymentResponse, OkResponse, UserAction};
use crate::timeutil::now_iso;

pub async fn check_payment(
    State(state): State<AppState>,
    AppJson(req): AppJson<CheckPaymentRequest>,
) -> Result<Json<CheckPaymentResponse>, ApiError> {
    let resp = scorer::check_payment(&state.config, &state.model, &state.llm, &state.tts, req).await?;
    Ok(Json(resp))
}

pub async fn record_action(
    State(state): State<AppState>,
    Path(txn_id): Path<String>,
    AppJson(req): AppJson<ActionRequest>,
) -> Result<Json<OkResponse>, ApiError> {
    let mut conn = db::connect(&state.config.db_path)
        .map_err(|e| ApiError::internal(format!("Database connect error: {e}")))?;

    let row: Option<(String, String, f64, String)> = conn
        .query_row(
            "SELECT user_id, payee_vpa, amount, decision FROM checks WHERE txn_id = ?1",
            rusqlite::params![txn_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .ok();

    let Some((user_id, payee_vpa, amount, decision)) = row else {
        return Err(ApiError::not_found(
            "TXN_NOT_FOUND",
            format!("No payment check with id {txn_id}"),
        ));
    };

    let ts = now_iso();
    let tx = conn
        .transaction()
        .map_err(|e| ApiError::internal(format!("Transaction error: {e}")))?;

    tx.execute(
        "INSERT INTO actions (txn_id, action, ts) VALUES (?1, ?2, ?3)",
        rusqlite::params![txn_id, req.action.as_str(), ts],
    )
    .map_err(|e| ApiError::internal(format!("Insert action error: {e}")))?;

    if req.action == UserAction::Proceeded && decision == "pass" {
        tx.execute(
            "INSERT INTO payment_history (user_id, payee_vpa, amount, ts) VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![user_id, payee_vpa, amount, ts],
        )
        .map_err(|e| ApiError::internal(format!("Insert history error: {e}")))?;
    }

    tx.commit()
        .map_err(|e| ApiError::internal(format!("Commit error: {e}")))?;

    Ok(Json(OkResponse::default()))
}
