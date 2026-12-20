use std::fs;
use std::path::PathBuf;

use serde::Deserialize;

use scamshield_backend::config::Config;
use scamshield_backend::engine::llm::{self, LlmClient, TextVerdict};

#[derive(Deserialize)]
struct EvalRow {
    text: String,
    label: String,
}

fn score(rows: &[EvalRow], preds: &[TextVerdict]) {
    let mut tp = 0usize;
    let mut fp = 0usize;
    let mut tn = 0usize;
    let mut fn_ = 0usize;
    let mut type_ok = 0usize;

    for (row, p) in rows.iter().zip(preds.iter()) {
        let truth = row.label != "none";
        if truth && p.is_scam_text {
            tp += 1;
            if p.scam_type.as_str() == row.label {
                type_ok += 1;
            }
        } else if truth {
            fn_ += 1;
        } else if p.is_scam_text {
            fp += 1;
        } else {
            tn += 1;
        }
    }

    let n = rows.len().max(1) as f64;
    let acc = ((tp + tn) as f64 / n * 1000.0).round() / 1000.0;
    let recall = (tp as f64 / (tp + fn_).max(1) as f64 * 1000.0).round() / 1000.0;
    let fpr = (fp as f64 / (fp + tn).max(1) as f64 * 1000.0).round() / 1000.0;
    let type_acc = (type_ok as f64 / tp.max(1) as f64 * 1000.0).round() / 1000.0;

    println!(
        "{{n: {}, accuracy: {acc}, recall: {recall}, false_positive_rate: {fpr}, scam_type_accuracy: {type_acc}}}",
        rows.len()
    );
}

#[tokio::main]
async fn main() {
    let cfg = Config::from_env();
    let llm = LlmClient::from_config(&cfg);
    let path = std::env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| cfg.backend_dir.join("tests/data/scam_texts.sample.jsonl"));

    let raw = match fs::read_to_string(&path) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("Could not read {}: {e}", path.display());
            std::process::exit(1);
        }
    };

    let rows: Vec<EvalRow> = raw
        .lines()
        .filter(|l| !l.trim().is_empty())
        .filter_map(|l| serde_json::from_str::<EvalRow>(l).ok())
        .collect();

    let fallback: Vec<TextVerdict> = rows
        .iter()
        .map(|r| llm::keyword_verdict(None, Some(&r.text), None))
        .collect();
    print!("keyword fallback: ");
    score(&rows, &fallback);

    if !llm.is_available() {
        println!("LLM: not available (set GROQ_API_KEY / OPENROUTER_API_KEY); only the fallback was measured");
        return;
    }

    let mut preds = Vec::with_capacity(rows.len());
    for r in &rows {
        preds.push(llm.classify_text(None, Some(&r.text), None).await);
    }
    if preds.iter().any(|p| p.source == "keyword_fallback") {
        println!("warning: some LLM calls failed and fell back; numbers below mix both");
    }
    print!("llm: ");
    score(&rows, &preds);
}
