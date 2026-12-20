use axum::{extract::State, Json};

use crate::app::AppState;
use crate::db;
use crate::errors::ApiError;
use crate::schemas::{ByDecision, LiveMetrics, MetricsResponse, ModelMetrics};

pub async fn metrics(State(state): State<AppState>) -> Result<Json<MetricsResponse>, ApiError> {
    let m = state.model.training_metrics();
    let thresholds = state.model.thresholds();
    let conn = db::connect(&state.config.db_path)
        .map_err(|e| ApiError::internal(format!("Database connect error: {e}")))?;

    let mut pass = 0i64;
    let mut warn = 0i64;
    let mut hard_stop = 0i64;

    {
        let mut stmt = conn
            .prepare("SELECT decision, COUNT(*) FROM checks GROUP BY decision")
            .map_err(|e| ApiError::internal(format!("Query error: {e}")))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
            .map_err(|e| ApiError::internal(format!("Query error: {e}")))?;
        for r in rows.flatten() {
            match r.0.as_str() {
                "pass" => pass = r.1,
                "warn" => warn = r.1,
                "hard_stop" => hard_stop = r.1,
                _ => {}
            }
        }
    }

    let (total_checks, avg_lat, llm_rate): (i64, Option<f64>, Option<f64>) = conn
        .query_row(
            "SELECT COUNT(*), AVG(latency_ms), AVG(llm_used) FROM checks",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(|e| ApiError::internal(format!("Aggregate error: {e}")))?;

    let (cancelled, proceeded): (Option<i64>, Option<i64>) = conn
        .query_row(
            "SELECT SUM(a.action = 'cancelled'), SUM(a.action = 'proceeded')
             FROM checks c
             JOIN actions a ON a.id = (SELECT MAX(id) FROM actions WHERE txn_id = c.txn_id)
             WHERE c.decision IN ('warn', 'hard_stop')",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|e| ApiError::internal(format!("Actions aggregate error: {e}")))?;

    let mule_accounts_flagged: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM payees WHERE mule_flag = 1",
            [],
            |r| r.get(0),
        )
        .map_err(|e| ApiError::internal(format!("Mule count error: {e}")))?;

    Ok(Json(MetricsResponse {
        model: ModelMetrics {
            test_set_size: m.test_set_size,
            catch_rate: m.catch_rate,
            false_positive_rate: m.false_positive_rate,
            precision: m.precision,
            thresholds,
        },
        live: LiveMetrics {
            total_checks,
            by_decision: ByDecision {
                pass,
                warn,
                hard_stop,
            },
            cancelled_after_warning: cancelled.unwrap_or(0),
            proceeded_after_warning: proceeded.unwrap_or(0),
            avg_latency_ms: avg_lat.unwrap_or(0.0).round() as i64,
            llm_call_rate: (llm_rate.unwrap_or(0.0) * 1000.0).round() / 1000.0,
        },
        mule_accounts_flagged,
    }))
}
