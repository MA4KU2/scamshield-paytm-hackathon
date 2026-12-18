use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use sha2::{Digest, Sha256};

use crate::schemas::Language;

#[derive(Debug)]
pub struct TtsClient {
    audio_dir: PathBuf,
    fallback_dir: PathBuf,
    enabled: bool,
    timeout: Duration,
    http: reqwest::Client,
    offline_until: Mutex<Option<Instant>>,
}

impl TtsClient {
    pub fn new(audio_dir: PathBuf, enabled: bool, timeout_s: f64) -> Self {
        Self {
            audio_dir,
            fallback_dir: std::env::temp_dir().join("scamshield-audio"),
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

    pub fn find_existing(&self, filename: &str) -> Option<PathBuf> {
        let primary = self.audio_dir.join(filename);
        if fs::metadata(&primary).is_ok_and(|m| m.len() > 0) {
            return Some(primary);
        }
        let secondary = self.fallback_dir.join(filename);
        if fs::metadata(&secondary).is_ok_and(|m| m.len() > 0) {
            return Some(secondary);
        }
        None
    }

    pub async fn audio_url(&self, text: &str, language: Language, generate: bool) -> Option<String> {
        let h = Self::audio_hash(text, language);
        let filename = format!("{h}.mp3");
        if self.find_existing(&filename).is_some() {
            return Some(format!("/static/audio/{filename}"));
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
                    for dir in [&self.audio_dir, &self.fallback_dir] {
                        if fs::create_dir_all(dir).is_ok() {
                            let target = dir.join(&filename);
                            let tmp = target.with_extension("part");
                            if fs::write(&tmp, &bytes).is_ok() && fs::rename(&tmp, &target).is_ok() {
                                return Some(format!("/static/audio/{filename}"));
                            }
                            let _ = fs::remove_file(&tmp);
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
