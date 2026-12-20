use std::path::Path;

use chrono::Duration;

use crate::db;
use crate::timeutil::now_ist;

pub const REPORT_THRESHOLD: i64 = 3;
pub const REPORT_WINDOW_DAYS: i64 = 30;
pub const VICTIM_THRESHOLD: i64 = 5;
pub const VICTIM_SCORE: i64 = 70;
pub const VICTIM_WINDOW_HOURS: i64 = 24;

pub fn report_count(db_path: &Path, vpa: &str) -> rusqlite::Result<i64> {
    let conn = db::connect(db_path)?;
    conn.query_row(
        "SELECT COUNT(DISTINCT reporter_id) FROM reports WHERE payee_vpa = ?1",
        rusqlite::params![vpa],
        |r| r.get(0),
    )
}

pub fn recompute(db_path: &Path, vpa: &str) -> rusqlite::Result<bool> {
    let now = now_ist();
    let since_reports = (now - Duration::days(REPORT_WINDOW_DAYS))
        .to_rfc3339_opts(chrono::SecondsFormat::Secs, false);
    let since_checks = (now - Duration::hours(VICTIM_WINDOW_HOURS))
        .to_rfc3339_opts(chrono::SecondsFormat::Secs, false);
    let now_s = now.to_rfc3339_opts(chrono::SecondsFormat::Secs, false);

    let mut conn = db::connect(db_path)?;
    let tx = conn.transaction()?;

    let recent_reporters: i64 = tx.query_row(
        "SELECT COUNT(DISTINCT reporter_id) FROM reports WHERE payee_vpa = ?1 AND ts >= ?2",
        rusqlite::params![vpa, since_reports],
        |r| r.get(0),
    )?;

    let risky_first_timers: i64 = tx.query_row(
        "SELECT COUNT(DISTINCT user_id) FROM checks
         WHERE payee_vpa = ?1 AND risk_score >= ?2 AND created_at >= ?3
           AND json_extract(features_json, '$.is_new_payee') = 1",
        rusqlite::params![vpa, VICTIM_SCORE, since_checks],
        |r| r.get(0),
    )?;

    let reason = if recent_reporters >= REPORT_THRESHOLD {
        Some(format!(
            "{recent_reporters} distinct scam reports in {REPORT_WINDOW_DAYS} days"
        ))
    } else if risky_first_timers >= VICTIM_THRESHOLD {
        Some(format!(
            "{risky_first_timers} first-time payers with high-risk payments in {VICTIM_WINDOW_HOURS}h"
        ))
    } else {
        None
    };

    let Some(reason) = reason else {
        let flagged: bool = tx
            .query_row(
                "SELECT mule_flag FROM payees WHERE vpa = ?1",
                rusqlite::params![vpa],
                |r| r.get::<_, i64>(0),
            )
            .map(|v| v != 0)
            .unwrap_or(false);
        return Ok(flagged);
    };

    tx.execute(
        "INSERT INTO payees (vpa, mule_flag, mule_reason, flagged_at) VALUES (?1, 1, ?2, ?3)
         ON CONFLICT(vpa) DO UPDATE SET
            mule_reason = CASE WHEN payees.mule_flag = 1 THEN payees.mule_reason ELSE excluded.mule_reason END,
            flagged_at  = CASE WHEN payees.mule_flag = 1 THEN payees.flagged_at  ELSE excluded.flagged_at  END,
            mule_flag = 1",
        rusqlite::params![vpa, reason, now_s],
    )?;
    tx.commit()?;
    Ok(true)
}
