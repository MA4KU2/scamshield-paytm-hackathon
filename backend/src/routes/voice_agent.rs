use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};

use crate::app::AppState;
use crate::db;
use crate::engine::voice_agent::{self, AgentContext};
use crate::engine::templates;
use crate::errors::{ApiError, AppJson};
use crate::schemas::{AgentSessionRequest, AgentSessionResponse, Decision, Reason, ScamType};

/// `POST /api/v1/checks/{txn_id}/agent-session`
///
/// Starts a live voice conversation about a paused payment. Returns a short-lived
/// ElevenLabs WebRTC token plus the context the agent needs.
pub async fn start_agent_session(
    State(state): State<AppState>,
    Path(txn_id): Path<String>,
    AppJson(req): AppJson<AgentSessionRequest>,
) -> Result<Json<AgentSessionResponse>, ApiError> {
    let el = &state.config.elevenlabs;
    if !el.agent_enabled() {
        return Err(ApiError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "VOICE_AGENT_NOT_CONFIGURED",
            "Set ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID to enable the voice assistant",
        ));
    }

    let conn = db::connect(&state.config.db_path)
        .map_err(|e| ApiError::internal(format!("Database connect error: {e}")))?;
    #[allow(clippy::type_complexity)]
    let row: Option<(String, Option<String>, f64, String, String, String, i64, i64, String)> = conn
        .query_row(
            "SELECT user_id, payee_name, amount, decision, scam_type, reasons_json, risk_score,
                    cooloff_seconds, language
             FROM checks WHERE txn_id = ?1",
            rusqlite::params![txn_id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                ))
            },
        )
        .ok();
    drop(conn);

    let Some((user_id, payee_name, amount, decision_s, scam_type_s, reasons_json, risk_score, cooloff, lang_s)) =
        row
    else {
        return Err(ApiError::not_found(
            "TXN_NOT_FOUND",
            format!("No payment check with id {txn_id}"),
        ));
    };

    // DPDP: the user's voice is processed by ElevenLabs, so this needs consent.
    if !db::user_consent(&state.config.db_path, &user_id) {
        return Err(ApiError::new(
            StatusCode::FORBIDDEN,
            "CONSENT_REQUIRED",
            "The voice assistant sends your voice to ElevenLabs. Allow AI processing in the privacy prompt to use it.",
        ));
    }

    let decision = match decision_s.as_str() {
        "hard_stop" => Decision::HardStop,
        "warn" => Decision::Warn,
        _ => Decision::Pass,
    };
    let language = req.language.unwrap_or(match lang_s.as_str() {
        "hi" => crate::schemas::Language::Hi,
        "mr" => crate::schemas::Language::Mr,
        _ => crate::schemas::Language::En,
    });
    let reasons: Vec<String> = serde_json::from_str::<Vec<Reason>>(&reasons_json)
        .unwrap_or_default()
        .into_iter()
        .map(|r| templates::reason_label(r.code, language).to_string())
        .collect();

    let dynamic_variables = voice_agent::dynamic_variables(&AgentContext {
        decision,
        risk_score,
        scam_type: ScamType::from_str_lossy(&scam_type_s),
        amount,
        payee_name: payee_name.as_deref(),
        reasons: &reasons,
        cooloff_seconds: cooloff,
        language,
    });

    let token = voice_agent::conversation_token(state.llm.http_client(), el)
        .await
        .map_err(|e| {
            tracing::warn!("voice agent token failed: {e}");
            ApiError::new(
                StatusCode::BAD_GATEWAY,
                "VOICE_AGENT_UNAVAILABLE",
                "Could not reach the voice assistant. Please try again.",
            )
        })?;

    Ok(Json(AgentSessionResponse {
        conversation_token: token,
        server_location: el.server_location.clone(),
        language,
        first_message: voice_agent::first_message(language, amount),
        dynamic_variables,
    }))
}
