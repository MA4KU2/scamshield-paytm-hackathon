use crate::schemas::Decision;

pub const WARN_SCORE: i64 = 40;
pub const HARD_STOP_SCORE: i64 = 70;

pub fn to_score(p: f64, p_warn: f64, p_hard: f64) -> i64 {
    let p = p.clamp(0.0, 1.0);
    if p < p_warn {
        let s = (WARN_SCORE as f64) * p / p_warn.max(1e-9);
        return (s as i64).min(WARN_SCORE - 1);
    }
    if p <= p_hard {
        let s = (WARN_SCORE as f64)
            + ((HARD_STOP_SCORE - WARN_SCORE) as f64) * (p - p_warn) / (p_hard - p_warn).max(1e-9);
        return (s as i64).clamp(WARN_SCORE, HARD_STOP_SCORE);
    }
    let s = (HARD_STOP_SCORE as f64)
        + ((100 - HARD_STOP_SCORE) as f64) * (p - p_hard) / (1.0 - p_hard).max(1e-9);
    (s.round() as i64).clamp(HARD_STOP_SCORE + 1, 100)
}

pub fn decide(score: i64, warn: i64, hard_stop: i64) -> Decision {
    if score > hard_stop {
        Decision::HardStop
    } else if score >= warn {
        Decision::Warn
    } else {
        Decision::Pass
    }
}
