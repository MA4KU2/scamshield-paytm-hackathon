use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use sha2::{Digest, Sha256};

use crate::schemas::Language;

#[derive(Debug)]
pub struct TtsClient {
    audio_dir: PathBuf,
    enabled: bool,
    timeout: Duration,
    http: reqwest::Client,
    offline_until: Mutex<Option<Instant>>,
}

impl TtsClient {
    pub fn new(audio_dir: PathBuf, enabled: bool, timeout_s: f64) -> Self {
        Self {
            audio_dir,
            enabled,
            timeout: Duration::from_secs_f64(timeout_s.max(0.2)),
            http: reqwest::Client::new(),
            offline_until: Mutex::new(None),
        }
    }

    pub fn audio_hash(text: &str, language: Language) -> String {
        let mut hasher = Sha256::new();
        hasher.update(format!("{}|{}", language.as_str(), text).as_bytes());
        let hex = format!("{:x}", hasher.finalize());
        hex[..16].to_string()
    }

    pub async fn audio_url(&self, text: &str, language: Language, generate: bool) -> Option<String> {
        let h = Self::audio_hash(text, language);
        let path = self.audio_dir.join(format!("{h}.mp3"));
        if let Ok(meta) = fs::metadata(&path) {
            if meta.len() > 0 {
                return Some(format!("/static/audio/{h}.mp3"));
            }
        }
        if !(generate && self.enabled) {
            return None;
        }
        if let Ok(guard) = self.offline_until.lock() {
            if let Some(until) = *guard {
                if Instant::now() < until {
                    return None;
                }
            }
        }

        let url = format!(
            "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl={}&q={}",
            language.as_str(),
            urlencoding::encode(text)
        );

        let resp = self
            .http
            .get(&url)
            .header(
                "User-Agent",
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
            )
            .timeout(self.timeout)
            .send()
            .await;

        match resp {
            Ok(r) if r.status().is_success() => match r.bytes().await {
                Ok(bytes) if !bytes.is_empty() => {
                    if fs::create_dir_all(&self.audio_dir).is_ok() {
                        let tmp = path.with_extension("part");
                        if fs::write(&tmp, &bytes).is_ok() && fs::rename(&tmp, &path).is_ok() {
                            return Some(format!("/static/audio/{h}.mp3"));
                        }
                    }
                    None
                }
                _ => {
                    self.mark_offline();
                    None
                }
            },
            Ok(r) => {
                tracing::warn!("TTS HTTP {} for lang={}", r.status(), language.as_str());
                self.mark_offline();
                None
            }
            Err(err) => {
                tracing::warn!("TTS failed ({}); audio_url=null for 60s", err);
                self.mark_offline();
                None
            }
        }
    }

    fn mark_offline(&self) {
        if let Ok(mut guard) = self.offline_until.lock() {
            *guard = Some(Instant::now() + Duration::from_secs(60));
        }
    }
}
