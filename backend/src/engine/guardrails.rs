use std::sync::OnceLock;

use regex::Regex;

use crate::schemas::TxnType;

pub const MULE_FLOOR: f64 = 75.0;
pub const COLLECT_RECEIVE_FLOOR: f64 = 80.0;

fn receive_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)(\brefund|\bcash\s*back|\bcashback|\bprize|\blottery|\breward|\bto\s+receive\b|\breceive\b|\bget\s+(?:your\s+)?money|\bcredit(?:ed)?\s+to\s+your|\bwin(?:ner|ning)?\b|मिलेगा|मिलेंगे|प्राप्त|रिफंड|कैशबैक|इनाम|लॉटरी|मिळेल|मिळतील|परतावा|बक्षीस|रिफंड|कॅशबॅक)",
        )
        .expect("valid receive regex")
    })
}

pub fn text_promises_money(texts: &[Option<&str>]) -> bool {
    let re = receive_regex();
    texts.iter().flatten().any(|t| !t.is_empty() && re.is_match(t))
}

pub fn apply(
    mut score: f64,
    mule_flag: bool,
    txn_type: TxnType,
    note: Option<&str>,
    shared_message: Option<&str>,
    llm_flags: &[String],
) -> (f64, Vec<&'static str>) {
    let mut fired = Vec::new();
    if mule_flag {
        if score < MULE_FLOOR {
            score = MULE_FLOOR;
        }
        fired.push("MULE_FLOOR");
    }

    let promises = text_promises_money(&[note, shared_message])
        || llm_flags.iter().any(|f| {
            let lower = f.to_ascii_lowercase();
            lower.contains("receive") || lower.contains("refund")
        });

    if txn_type == TxnType::Collect && promises {
        if score < COLLECT_RECEIVE_FLOOR {
            score = COLLECT_RECEIVE_FLOOR;
        }
        fired.push("COLLECT_PROMISES_MONEY");
    }

    (score, fired)
}
