//! Sets up the ElevenLabs voice agent used by "Talk to ScamShield".
//!
//! Already built an agent in the ElevenLabs dashboard? Connect it:
//!   cargo run --bin create_voice_agent -- --update <agent_id>
//! This keeps the agent's name, voice and LLM, and applies the ScamShield prompt,
//! context variables, language/greeting overrides and privacy settings.
//!
//! No agent yet? Create one:
//!   cargo run --bin create_voice_agent
//!
//! Add `--dry-run` to print the request body without calling ElevenLabs.
//! Reads ELEVENLABS_API_KEY from backend/.env or the environment.

use std::time::Duration;

use scamshield_backend::config::Config;
use scamshield_backend::engine::voice_agent;

#[tokio::main]
async fn main() {
    let cfg = Config::from_env();
    let el = &cfg.elevenlabs;
    let args: Vec<String> = std::env::args().collect();
    let dry_run = args.iter().any(|a| a == "--dry-run");
    let update_id = args
        .iter()
        .position(|a| a == "--update")
        .map(|i| args.get(i + 1).cloned().or_else(|| el.agent_id.clone()));

    let (method, url, body) = match update_id {
        Some(Some(id)) => (
            reqwest::Method::PATCH,
            format!("{}/v1/convai/agents/{}", el.base_url, urlencoding::encode(&id)),
            voice_agent::agent_update_body(el),
        ),
        Some(None) => {
            eprintln!("--update needs an agent id (or ELEVENLABS_AGENT_ID in backend/.env).");
            std::process::exit(2);
        }
        None => (
            reqwest::Method::POST,
            format!("{}/v1/convai/agents/create", el.base_url),
            voice_agent::agent_create_body(el),
        ),
    };

    if dry_run {
        println!("{method} {url}\n{}", serde_json::to_string_pretty(&body).unwrap_or_default());
        return;
    }

    let Some(key) = el.api_key.as_deref() else {
        eprintln!("ELEVENLABS_API_KEY is not set (backend/.env or environment).");
        std::process::exit(2);
    };

    let resp = reqwest::Client::new()
        .request(method.clone(), &url)
        .header("xi-api-key", key)
        .json(&body)
        .timeout(Duration::from_secs(30))
        .send()
        .await;

    let (status, text) = match resp {
        Ok(r) => (r.status(), r.text().await.unwrap_or_default()),
        Err(e) => {
            eprintln!("Could not reach ElevenLabs: {e}");
            std::process::exit(1);
        }
    };
    if !status.is_success() {
        eprintln!("ElevenLabs returned HTTP {status}:\n{text}");
        std::process::exit(1);
    }
    let agent_id = serde_json::from_str::<serde_json::Value>(&text)
        .ok()
        .and_then(|v| v.get("agent_id").and_then(|a| a.as_str()).map(str::to_string));

    match (method == reqwest::Method::PATCH, agent_id) {
        (true, id) => {
            let id = id.unwrap_or_else(|| url.rsplit('/').next().unwrap_or_default().to_string());
            println!("Updated agent {id} for ScamShield.");
            if el.agent_id.as_deref() != Some(id.as_str()) {
                println!("Add this line to backend/.env:\n\nELEVENLABS_AGENT_ID={id}");
            }
        }
        (false, Some(id)) => {
            println!("Created \"{}\"", voice_agent::AGENT_NAME);
            println!("Add this line to backend/.env:\n\nELEVENLABS_AGENT_ID={id}");
        }
        (false, None) => {
            eprintln!("Unexpected response: {text}");
            std::process::exit(1);
        }
    }
}
