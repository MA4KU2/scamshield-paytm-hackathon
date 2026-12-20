use std::collections::HashMap;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::engine::calibration::{decide as cal_decide, to_score, HARD_STOP_SCORE, WARN_SCORE};
use crate::engine::features::{safe_values, RawFeatures, FEATURE_ORDER, N_FEATURES};
use crate::schemas::{Decision, Thresholds};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TreeNode {
    pub value: f64,
    pub feature_idx: usize,
    pub num_threshold: f64,
    pub missing_go_to_left: bool,
    pub left: usize,
    pub right: usize,
    pub is_leaf: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ExportedModel {
    pub baseline_prediction: f64,
    pub n_features: usize,
    pub trees: Vec<Vec<TreeNode>>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ThresholdsFile {
    pub warn: i64,
    pub hard_stop: i64,
    #[serde(default = "default_p_warn")]
    pub p_warn: f64,
    #[serde(default = "default_p_hard")]
    pub p_hard_stop: f64,
}

fn default_p_warn() -> f64 {
    0.40
}
fn default_p_hard() -> f64 {
    0.70
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct TrainingMetricsFile {
    #[serde(default)]
    pub test_set_size: i64,
    #[serde(default)]
    pub catch_rate: f64,
    #[serde(default)]
    pub false_positive_rate: f64,
    #[serde(default)]
    pub precision: f64,
}

#[derive(Clone, Debug)]
struct ShapleyTerm {
    with_idx: Vec<usize>,
    without_idx: Vec<usize>,
    weights: Vec<f64>,
}

#[derive(Clone, Debug)]
pub struct ModelEngine {
    model: Option<ExportedModel>,
    thresholds: ThresholdsFile,
    metrics: TrainingMetricsFile,
    masks: Vec<[bool; N_FEATURES]>,
    plan: Vec<ShapleyTerm>,
    safe: [f64; N_FEATURES],
}

fn factorial(n: usize) -> f64 {
    (1..=n).fold(1.0, |acc, v| acc * (v as f64))
}

fn build_shapley_plan() -> (Vec<[bool; N_FEATURES]>, Vec<ShapleyTerm>) {
    let n = N_FEATURES;
    let total = 1usize << n;
    let mut masks = Vec::with_capacity(total);
    for m in 0..total {
        let mut row = [false; N_FEATURES];
        for (i, slot) in row.iter_mut().enumerate() {
            *slot = ((m >> i) & 1) == 1;
        }
        masks.push(row);
    }

    let fact: Vec<f64> = (0..=n).map(factorial).collect();
    let mut plan = Vec::with_capacity(n);
    for i in 0..n {
        let mut with_idx = Vec::with_capacity(total / 2);
        let mut without_idx = Vec::with_capacity(total / 2);
        let mut weights = Vec::with_capacity(total / 2);
        for m in 0..total {
            if ((m >> i) & 1) == 0 {
                let s = m.count_ones() as usize;
                without_idx.push(m);
                with_idx.push(m | (1 << i));
                weights.push(fact[s] * fact[n - s - 1] / fact[n]);
            }
        }
        plan.push(ShapleyTerm {
            with_idx,
            without_idx,
            weights,
        });
    }
    (masks, plan)
}

impl ModelEngine {
    pub fn from_artifacts(artifacts_dir: &Path) -> Self {
        let model = fs::read_to_string(artifacts_dir.join("model.json"))
            .ok()
            .and_then(|s| serde_json::from_str::<ExportedModel>(&s).ok());

        let thresholds = fs::read_to_string(artifacts_dir.join("thresholds.json"))
            .ok()
            .and_then(|s| serde_json::from_str::<ThresholdsFile>(&s).ok())
            .unwrap_or(ThresholdsFile {
                warn: WARN_SCORE,
                hard_stop: HARD_STOP_SCORE,
                p_warn: 0.40,
                p_hard_stop: 0.70,
            });

        let metrics = fs::read_to_string(artifacts_dir.join("metrics.json"))
            .ok()
            .and_then(|s| serde_json::from_str::<TrainingMetricsFile>(&s).ok())
            .unwrap_or_default();

        let (masks, plan) = build_shapley_plan();
        Self {
            model,
            thresholds,
            metrics,
            masks,
            plan,
            safe: safe_values(),
        }
    }

    pub fn is_loaded(&self) -> bool {
        self.model.is_some()
    }

    pub fn thresholds(&self) -> Thresholds {
        Thresholds {
            warn: self.thresholds.warn,
            hard_stop: self.thresholds.hard_stop,
        }
    }

    pub fn training_metrics(&self) -> &TrainingMetricsFile {
        &self.metrics
    }

    pub fn predict_proba_row(&self, x: &[f64; N_FEATURES]) -> Result<f64, String> {
        let model = self
            .model
            .as_ref()
            .ok_or_else(|| "Model not loaded. Run train_ml or provide ml/artifacts/model.json".to_string())?;
        let mut raw = model.baseline_prediction;
        for tree in &model.trees {
            let mut idx = 0usize;
            while !tree[idx].is_leaf {
                let node = &tree[idx];
                let val = x[node.feature_idx];
                let go_left = if val.is_nan() {
                    node.missing_go_to_left
                } else {
                    val <= node.num_threshold
                };
                idx = if go_left { node.left } else { node.right };
            }
            raw += tree[idx].value;
        }
        Ok(1.0 / (1.0 + (-raw).exp()))
    }

    pub fn score_with_contributions(
        &self,
        raw: &RawFeatures,
    ) -> Result<(f64, HashMap<&'static str, f64>), String> {
        let x = raw.vectorize();
        let mut probs = Vec::with_capacity(self.masks.len());
        let mut row = [0.0f64; N_FEATURES];
        for mask in &self.masks {
            for j in 0..N_FEATURES {
                row[j] = if mask[j] { x[j] } else { self.safe[j] };
            }
            probs.push(self.predict_proba_row(&row)?);
        }

        let p = *probs.last().unwrap_or(&0.0);
        let mut contrib = HashMap::with_capacity(N_FEATURES);
        for (idx, name) in FEATURE_ORDER.iter().enumerate() {
            let term = &self.plan[idx];
            let mut sum = 0.0;
            for ((&w_i, &wo_i), &wt) in term
                .with_idx
                .iter()
                .zip(term.without_idx.iter())
                .zip(term.weights.iter())
            {
                sum += wt * (probs[w_i] - probs[wo_i]);
            }
            contrib.insert(*name, sum);
        }
        Ok((p, contrib))
    }

    pub fn risk_score(&self, p: f64) -> i64 {
        to_score(p, self.thresholds.p_warn, self.thresholds.p_hard_stop)
    }

    pub fn decide(&self, score: i64) -> Decision {
        cal_decide(score, self.thresholds.warn, self.thresholds.hard_stop)
    }
}
