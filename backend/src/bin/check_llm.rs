use serde_json::Value;

use scamshield_backend::config::Config;
use scamshield_backend::engine::llm::LlmClient;
use scamshield_backend::schemas::{Language, ReasonCode};

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    let cfg = Config::from_env();
    let llm = LlmClient::from_config(&cfg);

    println!("LLM_PROVIDERS = {:?}", cfg.llm_providers);
    for p in &cfg.llm_providers {
        if p != "ai_gateway" && p != "groq" && p != "openrouter" {
            println!("- {p}: {}", if llm.has_key(p) { "key set" } else { "no key" });
            continue;
        }
        let Some(key) = llm.api_key(p) else {
            println!("- {p}: no key (set {}_API_KEY in .env)", p.to_uppercase());
            continue;
        };
        let base = llm.base_url(p).unwrap_or_default();
        let resp = llm
            .http_client()
            .get(format!("{base}/models"))
            .header("Authorization", format!("Bearer {key}"))
            .timeout(std::time::Duration::from_secs(10))
            .send()
            .await;

        match resp {
            Ok(r) => {
                let status = r.status();
                let mut ids: Vec<String> = if status.is_success() {
                    r.json::<Value>()
                        .await
                        .ok()
                        .and_then(|v| v.get("data").and_then(|d| d.as_array()).cloned())
                        .unwrap_or_default()
                        .into_iter()
                        .filter_map(|m| m.get("id").and_then(|id| id.as_str()).map(str::to_string))
                        .collect()
                } else {
                    Vec::new()
                };
                if p == "openrouter" {
                    ids.retain(|id| id.ends_with(":free"));
                }
                ids.sort();
                let model = llm.model_name(p);
                let ok = ids.iter().any(|id| id == model);
                println!(
                    "- {p}: HTTP {}; configured model {:?} {}",
                    status.as_u16(),
                    model,
                    if ok { "is available" } else { "NOT FOUND" }
                );
            }
            Err(err) => println!("- {p}: request error: {err}"),
        }
    }

    println!("\nTest call (classify a KYC scam text):");
    let v = llm
        .classify_text(
            Some("KYC refund - enter PIN to receive"),
            Some("Your KYC expires today, accept request"),
            None,
        )
        .await;
    println!(
        "  source: {} | provider: {:?} | is_scam={} scam_type={:?} confidence={}",
        v.source,
        llm.last_provider(),
        v.is_scam_text,
        v.scam_type,
        v.confidence
    );

    let w = llm
        .write_warning(
            scamshield_backend::schemas::ScamType::CollectRequestScam,
            &[ReasonCode::CollectRequest, ReasonCode::OnCall],
            Language::Hi,
            4999.0,
            Some("KYC Desk"),
            true,
        )
        .await;
    println!("  hi warning: {} | {} | {}", w.source, w.title, w.message);
}
