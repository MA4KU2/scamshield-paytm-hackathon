use chrono::{DateTime, FixedOffset, NaiveDateTime, TimeZone};

pub fn ist_offset() -> FixedOffset {
    FixedOffset::east_opt(5 * 3600 + 30 * 60).expect("valid IST offset")
}

pub fn now_ist() -> DateTime<FixedOffset> {
    let utc = chrono::Utc::now();
    let ist = utc.with_timezone(&ist_offset());
    ist.date_naive()
        .and_hms_opt(
            chrono::Timelike::hour(&ist),
            chrono::Timelike::minute(&ist),
            chrono::Timelike::second(&ist),
        )
        .and_then(|naive| ist_offset().from_local_datetime(&naive).single())
        .unwrap_or(ist)
}

pub fn now_iso() -> String {
    now_ist().to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

pub fn parse_local_time(value: Option<&str>) -> DateTime<FixedOffset> {
    let Some(raw) = value.map(str::trim).filter(|s| !s.is_empty()) else {
        return now_ist();
    };
    if let Ok(dt) = DateTime::parse_from_rfc3339(raw) {
        return dt;
    }
    if let Ok(dt) = DateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S%:z") {
        return dt;
    }
    if let Ok(naive) = NaiveDateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S") {
        if let Some(dt) = ist_offset().from_local_datetime(&naive).single() {
            return dt;
        }
    }
    if let Ok(naive) = NaiveDateTime::parse_from_str(raw, "%Y-%m-%d %H:%M:%S") {
        if let Some(dt) = ist_offset().from_local_datetime(&naive).single() {
            return dt;
        }
    }
    now_ist()
}

pub fn format_when_text(dt: &DateTime<FixedOffset>) -> String {
    format!("{} IST", dt.format("%d %b %Y at %H:%M"))
}
