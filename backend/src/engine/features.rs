use std::path::Path;

use chrono::Timelike;
use serde::{Deserialize, Serialize};

use crate::db;
use crate::schemas::{ReasonCode, TxnType};
use crate::timeutil::parse_local_time;

pub const DEFAULT_TIME_TO_CONFIRM_MS: i64 = 15_000;
pub const N_FEATURES: usize = 8;

pub const FEATURE_ORDER: [&str; N_FEATURES] = [
    "is_new_payee",
    "is_collect_request",
    "log_amount_ratio",
    "payee_report_count",
    "mule_flag",
    "on_active_call",
    "is_odd_hour",
    "log_time_to_confirm",
];

pub fn safe_values() -> [f64; N_FEATURES] {
    [
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
        15_000.0_f64.ln(),
    ]
}

pub fn feature_reason(feature_name: &str) -> ReasonCode {
    match feature_name {
        "is_new_payee" => ReasonCode::NewPayee,
        "is_collect_request" => ReasonCode::CollectRequest,
        "log_amount_ratio" => ReasonCode::HighAmount,
        "payee_report_count" => ReasonCode::ReportedPayee,
        "mule_flag" => ReasonCode::MuleAccount,
        "on_active_call" => ReasonCode::OnCall,
        "is_odd_hour" => ReasonCode::OddHour,
        "log_time_to_confirm" => ReasonCode::Rushed,
        _ => ReasonCode::NewPayee,
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RawFeatures {
    pub is_new_payee: bool,
    pub is_collect_request: bool,
    pub amount: f64,
    pub user_median_amount: f64,
    pub amount_ratio: f64,
    pub payee_report_count: i64,
    pub mule_flag: bool,
    pub on_active_call: bool,
    pub local_hour: u32,
    pub is_odd_hour: bool,
    pub time_to_confirm_ms: i64,
}

impl RawFeatures {
    pub fn vectorize(&self) -> [f64; N_FEATURES] {
        let ratio = self.amount_ratio.max(1e-3);
        let ttc = (self.time_to_confirm_ms as f64).max(200.0);
        [
            if self.is_new_payee { 1.0 } else { 0.0 },
            if self.is_collect_request { 1.0 } else { 0.0 },
            ratio.ln(),
            self.payee_report_count.min(50) as f64,
            if self.mule_flag { 1.0 } else { 0.0 },
            if self.on_active_call { 1.0 } else { 0.0 },
            if self.is_odd_hour { 1.0 } else { 0.0 },
            ttc.ln(),
        ]
    }
}

pub fn is_odd_hour(hour: u32) -> bool {
    hour >= 23 || hour < 5
}

fn median(values: &mut [f64]) -> Option<f64> {
    if values.is_empty() {
        return None;
    }
    values.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let mid = values.len() / 2;
    if values.len() % 2 == 1 {
        Some(values[mid])
    } else {
        Some((values[mid - 1] + values[mid]) / 2.0)
    }
}

pub fn build(
    db_path: &Path,
    default_median_amount: f64,
    user_id: &str,
    payee_vpa: &str,
    amount: f64,
    txn_type: TxnType,
    on_active_call: bool,
    local_time: Option<&str>,
    time_to_confirm_ms: Option<i64>,
) -> rusqlite::Result<RawFeatures> {
    let conn = db::connect(db_path)?;

    let paid_before: bool = conn
        .query_row(
            "SELECT 1 FROM payment_history WHERE user_id = ?1 AND payee_vpa = ?2 LIMIT 1",
            rusqlite::params![user_id, payee_vpa],
            |_| Ok(()),
        )
        .is_ok();

    let mut amounts: Vec<f64> = {
        let mut stmt = conn.prepare("SELECT amount FROM payment_history WHERE user_id = ?1")?;
        let mapped = stmt.query_map(rusqlite::params![user_id], |r| r.get::<_, f64>(0))?;
        mapped.filter_map(Result::ok).collect()
    };

    let reports: i64 = conn.query_row(
        "SELECT COUNT(DISTINCT reporter_id) FROM reports WHERE payee_vpa = ?1",
        rusqlite::params![payee_vpa],
        |r| r.get(0),
    )?;

    let mule_flag: bool = conn
        .query_row(
            "SELECT mule_flag FROM payees WHERE vpa = ?1",
            rusqlite::params![payee_vpa],
            |r| r.get::<_, i64>(0),
        )
        .map(|v| v != 0)
        .unwrap_or(false);

    let user_median = median(&mut amounts).unwrap_or(default_median_amount);
    let hour = parse_local_time(local_time).hour();

    Ok(RawFeatures {
        is_new_payee: !paid_before,
        is_collect_request: txn_type == TxnType::Collect,
        amount,
        user_median_amount: (user_median * 100.0).round() / 100.0,
        amount_ratio: ((amount / user_median.max(1.0)) * 10000.0).round() / 10000.0,
        payee_report_count: reports,
        mule_flag,
        on_active_call,
        local_hour: hour,
        is_odd_hour: is_odd_hour(hour),
        time_to_confirm_ms: time_to_confirm_ms.unwrap_or(DEFAULT_TIME_TO_CONFIRM_MS),
    })
}
