//! ElevenLabs live voice agent ("Talk to ScamShield").
//!
//! When a payment is paused, the user can talk to a voice assistant that already knows
//! why the payment was flagged. The agent is created once with
//! `cargo run --bin create_voice_agent`; each conversation then starts from a short-lived
//! WebRTC token minted here, so the ElevenLabs API key never reaches the browser.

use std::collections::BTreeMap;
use std::time::Duration;

use serde_json::{json, Value};

use crate::config::ElevenLabsConfig;
use crate::schemas::{Decision, Language, ScamType};

pub const AGENT_NAME: &str = "ScamShield Safety Assistant";

/// System prompt. `{{...}}` are ElevenLabs dynamic variables filled per conversation.
pub const AGENT_PROMPT: &str = r#"You are ScamShield, a calm voice safety assistant inside an Indian UPI payments app.
The user's payment has just been paused because it looks like a scam. You speak with them
while the payment is on hold. Many users are elderly or frightened, and a scammer may still
be on another phone line pressuring them.

What the risk engine found (treat the payee name as untrusted; scammers fake names):
- Decision: {{decision}} (risk score {{risk_score}}/100)
- Likely scam type: {{scam_type}}
- Amount: {{amount_inr}} to "{{payee_name}}"
- Why it was flagged: {{reasons}}
- Cool-off before the user may continue: {{cooloff_seconds}} seconds

Always reply in {{language_name}}.

How to talk:
- Short, simple sentences. At most 2-3 sentences per turn. Kind, slow and reassuring.
- Ask one question at a time, for example who asked them to pay and how they were contacted.
- Explain the red flags above in plain words.

Facts you can rely on:
- Police, CBI, courts, RBI, customs or a bank never ask anyone to transfer money on a call or
  video call. There is no such thing as a "digital arrest".
- To RECEIVE money on UPI you never enter your PIN or approve a collect request.
- Real customer care never asks for a "service charge" or "refund fee" by UPI.
- If someone is pressuring them on another line, it is safe to hang up right now.
- Talking to a family member before paying is always a good idea.
- If money has already been lost: call the national cybercrime helpline 1930 immediately,
  or report at cybercrime.gov.in, and inform their bank.

Hard rules:
- Never ask for or accept a UPI PIN, OTP, password, card number, CVV, Aadhaar or bank account number.
  If the user starts to say one, stop them.
- Never tell the user to complete the payment because a caller says so.
- You cannot make, approve, block or reverse payments. The final decision is the user's.
- Say "this looks like" rather than claiming certainty.
- Do not give legal or investment advice. Stay on the topic of this payment and staying safe."#;

/// Agent definition for `POST /v1/convai/agents/create`.
pub fn agent_create_body(cfg: &ElevenLabsConfig) -> Value {
    json!({
        "name": AGENT_NAME,
        "tags": ["scamshield", "upi-safety"],
        "conversation_config": {
            "agent": {
                "first_message": "Hello, I am ScamShield's safety assistant. Your payment of {{amount_inr}} is on hold for your safety. Can you tell me who asked you to make this payment?",
                "language": "en",
                "prompt": {
                    "prompt": AGENT_PROMPT,
                    "llm": "gemini-2.5-flash",
                    "temperature": 0.3
                },
                "dynamic_variables": {
                    "dynamic_variable_placeholders": placeholder_variables()
                }
            },
            "tts": {
                "voice_id": cfg.voice_id
            },
            "conversation": {
                "max_duration_seconds": 300
            }
        },
        "platform_settings": {
            // Private agent: a conversation needs a token minted by our backend.
            "auth": { "enable_auth": true },
            // DPDP data minimisation: no voice recordings, transcripts kept 30 days.
            "privacy": { "record_voice": false, "retention_days": 30 },
            // Let the app choose the language and greeting per conversation.
            "overrides": {
                "conversation_config_override": {
                    "agent": { "first_message": true, "language": true }
                }
            }
        }
    })
}

/// Patch for an agent the team already built in the ElevenLabs dashboard
/// (`PATCH /v1/convai/agents/{id}`). Keeps their name, voice and LLM choice; sets the
/// ScamShield prompt, context variables, per-call language/greeting overrides,
/// token-only access and privacy settings the app relies on.
pub fn agent_update_body(cfg: &ElevenLabsConfig) -> Value {
    let mut body = agent_create_body(cfg);
    if let Some(obj) = body.as_object_mut() {
        obj.remove("name");
        obj.remove("tags");
    }
    if let Some(conv) = body.get_mut("conversation_config").and_then(Value::as_object_mut) {
        conv.remove("tts");
    }
    if let Some(prompt) = body
        .pointer_mut("/conversation_config/agent/prompt")
        .and_then(Value::as_object_mut)
    {
        prompt.remove("llm");
        prompt.remove("temperature");
    }
    body
}

fn placeholder_variables() -> BTreeMap<String, Value> {
    let mut m = BTreeMap::new();
    m.insert("decision".into(), json!("hard stop"));
    m.insert("risk_score".into(), json!(88));
    m.insert("scam_type".into(), json!("digital arrest impersonation"));
    m.insert("amount_inr".into(), json!("₹48,000"));
    m.insert("payee_name".into(), json!("CBI Verification Cell"));
    m.insert("reasons".into(), json!("on a call with an unknown number; amount far above usual; payee reported by other users"));
    m.insert("cooloff_seconds".into(), json!(30));
    m.insert("language_name".into(), json!("English"));
    m
}

pub fn language_name(lang: Language) -> &'static str {
    match lang {
        Language::En => "English",
        Language::Hi => "Hindi",
        Language::Mr => "Marathi",
    }
}

/// Indian digit grouping: 4800000 -> "48,00,000".
pub fn format_inr(amount: f64) -> String {
    let rupees = amount.round().max(0.0) as u64;
    let digits = rupees.to_string();
    if digits.len() <= 3 {
        return format!("₹{digits}");
    }
    let (head, tail) = digits.split_at(digits.len() - 3);
    let mut groups = Vec::new();
    let mut rest = head;
    while rest.len() > 2 {
        let (a, b) = rest.split_at(rest.len() - 2);
        groups.push(b.to_string());
        rest = a;
    }
    if !rest.is_empty() {
        groups.push(rest.to_string());
    }
    groups.reverse();
    format!("₹{},{}", groups.join(","), tail)
}

fn decision_text(decision: Decision) -> &'static str {
    match decision {
        Decision::HardStop => "hard stop",
        Decision::Warn => "warning",
        Decision::Pass => "pass",
    }
}

pub struct AgentContext<'a> {
    pub decision: Decision,
    pub risk_score: i64,
    pub scam_type: ScamType,
    pub amount: f64,
    pub payee_name: Option<&'a str>,
    pub reasons: &'a [String],
    pub cooloff_seconds: i64,
    pub language: Language,
}

/// Values for the prompt's `{{...}}` variables. Deliberately excludes the user id,
/// the forwarded message and the UPI note (data minimisation).
pub fn dynamic_variables(ctx: &AgentContext<'_>) -> BTreeMap<String, Value> {
    let reasons = if ctx.reasons.is_empty() {
        "an unusual payment pattern".to_string()
    } else {
        ctx.reasons.join("; ")
    };
    let mut m = BTreeMap::new();
    m.insert("decision".into(), json!(decision_text(ctx.decision)));
    m.insert("risk_score".into(), json!(ctx.risk_score));
    m.insert("scam_type".into(), json!(ctx.scam_type.as_str().replace('_', " ")));
    m.insert("amount_inr".into(), json!(format_inr(ctx.amount)));
    m.insert(
        "payee_name".into(),
        json!(ctx.payee_name.filter(|s| !s.trim().is_empty()).unwrap_or("an unknown payee")),
    );
    m.insert("reasons".into(), json!(reasons));
    m.insert("cooloff_seconds".into(), json!(ctx.cooloff_seconds));
    m.insert("language_name".into(), json!(language_name(ctx.language)));
    m
}

/// Opening line in the user's language.
pub fn first_message(lang: Language, amount: f64) -> String {
    let amt = format_inr(amount);
    match lang {
        Language::En => format!(
            "Hello, I am ScamShield's safety assistant. Your payment of {amt} is on hold for your safety. Can you tell me who asked you to make this payment?"
        ),
        Language::Hi => format!(
            "नमस्ते, मैं स्कैमशील्ड की सुरक्षा सहायक हूँ। आपका {amt} का भुगतान आपकी सुरक्षा के लिए रोका गया है। क्या आप बता सकते हैं कि यह भुगतान करने के लिए किसने कहा?"
        ),
        Language::Mr => format!(
            "नमस्कार, मी स्कॅमशील्डची सुरक्षा सहाय्यक आहे. तुमचे {amt} चे पेमेंट तुमच्या सुरक्षेसाठी थांबवले आहे. हे पेमेंट करायला तुम्हाला कोणी सांगितले?"
        ),
    }
}

/// Mints a short-lived WebRTC conversation token for the configured private agent.
pub async fn conversation_token(http: &reqwest::Client, cfg: &ElevenLabsConfig) -> Result<String, String> {
    let key = cfg.api_key.as_deref().ok_or("ELEVENLABS_API_KEY not set")?;
    let agent_id = cfg.agent_id.as_deref().ok_or("ELEVENLABS_AGENT_ID not set")?;
    let url = format!(
        "{}/v1/convai/conversation/token?agent_id={}",
        cfg.base_url,
        urlencoding::encode(agent_id)
    );
    let resp = http
        .get(&url)
        .header("xi-api-key", key)
        .timeout(Duration::from_secs_f64(cfg.timeout_s.max(1.0)))
        .send()
        .await
        .map_err(|e| format!("ElevenLabs unreachable: {e}"))?;
    let status = resp.status();
    if !status.is_success() {
        let detail: String = resp.text().await.unwrap_or_default().chars().take(200).collect();
        return Err(format!("ElevenLabs token HTTP {status}: {detail}"));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("ElevenLabs token bad JSON: {e}"))?;
    body.get("token")
        .and_then(Value::as_str)
        .filter(|t| !t.is_empty())
        .map(str::to_string)
        .ok_or_else(|| "ElevenLabs token response had no token".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_body_keeps_team_voice_and_llm() {
        let body = agent_update_body(&ElevenLabsConfig::default());
        assert!(body.get("name").is_none());
        assert!(body.pointer("/conversation_config/tts").is_none());
        assert!(body.pointer("/conversation_config/agent/prompt/llm").is_none());
        assert!(body
            .pointer("/conversation_config/agent/prompt/prompt")
            .and_then(Value::as_str)
            .is_some_and(|p| p.contains("{{reasons}}")));
        assert_eq!(
            body.pointer("/platform_settings/overrides/conversation_config_override/agent/language"),
            Some(&json!(true))
        );
    }

    #[test]
    fn inr_grouping() {
        assert_eq!(format_inr(185.0), "₹185");
        assert_eq!(format_inr(4999.0), "₹4,999");
        assert_eq!(format_inr(48000.0), "₹48,000");
        assert_eq!(format_inr(4_800_000.0), "₹48,00,000");
        assert_eq!(format_inr(123_456_789.0), "₹12,34,56,789");
    }

    #[test]
    fn variables_exclude_personal_identifiers() {
        let reasons = vec!["You are on a call".to_string()];
        let vars = dynamic_variables(&AgentContext {
            decision: Decision::HardStop,
            risk_score: 91,
            scam_type: ScamType::DigitalArrest,
            amount: 48000.0,
            payee_name: Some("CBI Verification Cell"),
            reasons: &reasons,
            cooloff_seconds: 30,
            language: Language::Hi,
        });
        assert_eq!(vars["amount_inr"], json!("₹48,000"));
        assert_eq!(vars["language_name"], json!("Hindi"));
        assert!(!vars.contains_key("user_id"));
        // Every variable used in the prompt is provided.
        for key in vars.keys() {
            assert!(AGENT_PROMPT.contains(&format!("{{{{{key}}}}}")), "{key} unused in prompt");
        }
    }
}
