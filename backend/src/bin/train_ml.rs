use std::collections::{BTreeMap, HashSet};
use std::fs;

use rand::rngs::StdRng;
use rand::{Rng, SeedableRng};
use serde::Serialize;

use scamshield_backend::config::Config;
use scamshield_backend::engine::calibration::{decide, to_score, HARD_STOP_SCORE, WARN_SCORE};
use scamshield_backend::engine::features::{is_odd_hour, RawFeatures, FEATURE_ORDER, N_FEATURES};
use scamshield_backend::engine::model::{ExportedModel, TreeNode};
use scamshield_backend::schemas::Decision;

const SEED: u64 = 42;
const N_ROWS: usize = 20_000;
const SCAM_RATE: f64 = 0.15;
const WARN_MAX_FPR: f64 = 0.03;
const HARD_STOP_MAX_FPR: f64 = 0.01;
const N_TREES: usize = 120;
const MAX_DEPTH: usize = 4;
const LEARNING_RATE: f64 = 0.08;
const MIN_SAMPLES_LEAF: usize = 20;
const L2_REG: f64 = 1.0;

#[derive(Clone, Debug, Serialize)]
struct SyntheticRow {
    archetype: String,
    is_new_payee: u8,
    is_collect_request: u8,
    amount: f64,
    user_median_amount: f64,
    amount_ratio: f64,
    payee_report_count: i64,
    mule_flag: u8,
    on_active_call: u8,
    local_hour: u32,
    is_odd_hour: u8,
    time_to_confirm_ms: i64,
    label: u8,
}

fn rand_normal(rng: &mut StdRng) -> f64 {
    let u1 = rng.gen::<f64>().max(1e-12);
    let u2 = rng.gen::<f64>();
    (-2.0 * u1.ln()).sqrt() * (2.0 * std::f64::consts::PI * u2).cos()
}

fn lognormal(rng: &mut StdRng, mu: f64, sigma: f64) -> f64 {
    (mu + sigma * rand_normal(rng)).exp()
}

fn poisson(rng: &mut StdRng, lambda: f64) -> i64 {
    let l = (-lambda).exp();
    let mut k = 0;
    let mut p = 1.0;
    loop {
        k += 1;
        p *= rng.gen::<f64>();
        if p <= l {
            return k - 1;
        }
    }
}

fn pick_hour(rng: &mut StdRng, night_prob: f64) -> u32 {
    if rng.gen::<f64>() < night_prob {
        const NIGHT: [u32; 6] = [23, 0, 1, 2, 3, 4];
        NIGHT[rng.gen_range(0..NIGHT.len())]
    } else {
        let h = (14.0 + 4.0 * rand_normal(rng)).clamp(5.0, 22.0) as u32;
        h
    }
}

fn gen_row(rng: &mut StdRng, archetype: &str, label: u8) -> SyntheticRow {
    let median = lognormal(rng, 700.0_f64.ln(), 0.6).clamp(80.0, 15000.0);
    let (new, collect, amount, reports, mule, call, hour, ttc) = match archetype {
        "legit" => (
            rng.gen::<f64>() < 0.18,
            rng.gen::<f64>() < 0.05,
            median * lognormal(rng, 0.0, 0.8),
            poisson(rng, 0.03),
            rng.gen::<f64>() < 0.002,
            rng.gen::<f64>() < 0.08,
            pick_hour(rng, 0.06),
            lognormal(rng, 14000.0_f64.ln(), 0.6),
        ),
        "legit_big_new" => (
            rng.gen::<f64>() < 0.85,
            rng.gen::<f64>() < 0.03,
            median * lognormal(rng, 15.0_f64.ln(), 0.7),
            0,
            false,
            rng.gen::<f64>() < 0.2,
            pick_hour(rng, 0.05),
            lognormal(rng, 22000.0_f64.ln(), 0.6),
        ),
        "collect_request_scam" => {
            let amt = if rng.gen::<f64>() < 0.5 {
                [999.0, 1999.0, 2999.0, 4999.0, 7500.0][rng.gen_range(0..5)]
            } else {
                median * lognormal(rng, 4.0_f64.ln(), 0.7)
            };
            (
                rng.gen::<f64>() < 0.9,
                rng.gen::<f64>() < 0.88,
                amt,
                poisson(rng, 1.2),
                rng.gen::<f64>() < 0.15,
                rng.gen::<f64>() < 0.55,
                pick_hour(rng, 0.15),
                lognormal(rng, 7000.0_f64.ln(), 0.6),
            )
        }
        "fake_customer_care" => {
            let amt = if rng.gen::<f64>() < 0.7 {
                [10.0, 499.0, 1999.0, 4999.0, 9999.0][rng.gen_range(0..5)]
            } else {
                median * lognormal(rng, 5.0_f64.ln(), 0.6)
            };
            (
                rng.gen::<f64>() < 0.92,
                rng.gen::<f64>() < 0.06,
                amt,
                poisson(rng, 1.5),
                rng.gen::<f64>() < 0.3,
                rng.gen::<f64>() < 0.85,
                pick_hour(rng, 0.08),
                lognormal(rng, 5000.0_f64.ln(), 0.6),
            )
        }
        "kyc_scam" => (
            rng.gen::<f64>() < 0.9,
            rng.gen::<f64>() < 0.35,
            median * lognormal(rng, 3.0_f64.ln(), 0.8),
            poisson(rng, 0.8),
            rng.gen::<f64>() < 0.15,
            rng.gen::<f64>() < 0.7,
            pick_hour(rng, 0.1),
            lognormal(rng, 7000.0_f64.ln(), 0.7),
        ),
        "digital_arrest" => (
            rng.gen::<f64>() < 0.85,
            rng.gen::<f64>() < 0.03,
            median * lognormal(rng, 40.0_f64.ln(), 0.8),
            poisson(rng, 0.6),
            rng.gen::<f64>() < 0.12,
            rng.gen::<f64>() < 0.92,
            pick_hour(rng, 0.45),
            lognormal(rng, 6000.0_f64.ln(), 0.6),
        ),
        _ => (
            rng.gen::<f64>() < 0.6,
            rng.gen::<f64>() < 0.2,
            median * lognormal(rng, 1.5_f64.ln(), 0.8),
            poisson(rng, 0.4),
            rng.gen::<f64>() < 0.05,
            rng.gen::<f64>() < 0.25,
            pick_hour(rng, 0.1),
            lognormal(rng, 11000.0_f64.ln(), 0.6),
        ),
    };

    let amount = ((amount * 100.0).round() / 100.0).clamp(1.0, 200_000.0);
    SyntheticRow {
        archetype: archetype.to_string(),
        is_new_payee: new as u8,
        is_collect_request: collect as u8,
        amount,
        user_median_amount: (median * 100.0).round() / 100.0,
        amount_ratio: ((amount / median) * 10000.0).round() / 10000.0,
        payee_report_count: reports,
        mule_flag: mule as u8,
        on_active_call: call as u8,
        local_hour: hour,
        is_odd_hour: is_odd_hour(hour) as u8,
        time_to_confirm_ms: (ttc as i64).clamp(500, 300_000),
        label,
    }
}

fn generate_dataset() -> Vec<SyntheticRow> {
    let mut rng = StdRng::seed_from_u64(SEED);
    let n_scam = (N_ROWS as f64 * SCAM_RATE).round() as usize;
    let n_legit = N_ROWS - n_scam;
    let n_big_new = (n_legit as f64 * 0.06) as usize;

    let mut rows = Vec::with_capacity(N_ROWS);
    for _ in 0..n_big_new {
        rows.push(gen_row(&mut rng, "legit_big_new", 0));
    }
    for _ in 0..(n_legit - n_big_new) {
        rows.push(gen_row(&mut rng, "legit", 0));
    }

    let mix = [
        ("collect_request_scam", 0.28),
        ("fake_customer_care", 0.54),
        ("kyc_scam", 0.76),
        ("digital_arrest", 0.90),
        ("low_signal_scam", 1.00),
    ];
    for _ in 0..n_scam {
        let p: f64 = rng.gen();
        let arch = mix.iter().find(|(_, cum)| p <= *cum).map(|(a, _)| *a).unwrap_or("low_signal_scam");
        rows.push(gen_row(&mut rng, arch, 1));
    }

    // Fisher-Yates shuffle
    for i in (1..rows.len()).rev() {
        let j = rng.gen_range(0..=i);
        rows.swap(i, j);
    }
    rows
}

fn build_tree(
    x: &[[f64; N_FEATURES]],
    grad: &[f64],
    hess: &[f64],
    indices: &[usize],
    depth: usize,
    nodes: &mut Vec<TreeNode>,
) -> usize {
    let sum_g: f64 = indices.iter().map(|&i| grad[i]).sum();
    let sum_h: f64 = indices.iter().map(|&i| hess[i]).sum();
    let leaf_val = -LEARNING_RATE * sum_g / (sum_h + L2_REG);

    let my_idx = nodes.len();
    nodes.push(TreeNode {
        value: leaf_val,
        feature_idx: 0,
        num_threshold: 0.0,
        missing_go_to_left: true,
        left: 0,
        right: 0,
        is_leaf: true,
    });

    if depth >= MAX_DEPTH || indices.len() < MIN_SAMPLES_LEAF * 2 {
        return my_idx;
    }

    let parent_score = (sum_g * sum_g) / (sum_h + L2_REG);
    let mut best_gain = 1e-6;
    let mut best_feat = 0usize;
    let mut best_thr = 0.0;

    for feat in 0..N_FEATURES {
        let mut pairs: Vec<(f64, usize)> = indices.iter().map(|&i| (x[i][feat], i)).collect();
        pairs.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));

        let n = pairs.len();
        let mut g_left = 0.0;
        let mut h_left = 0.0;

        for pos in 0..(n - 1) {
            let idx = pairs[pos].1;
            g_left += grad[idx];
            h_left += hess[idx];
            if (pairs[pos].0 - pairs[pos + 1].0).abs() < 1e-12 {
                continue;
            }
            if (pos + 1) < MIN_SAMPLES_LEAF || (n - pos - 1) < MIN_SAMPLES_LEAF {
                continue;
            }
            let g_right = sum_g - g_left;
            let h_right = sum_h - h_left;
            let gain = (g_left * g_left) / (h_left + L2_REG)
                + (g_right * g_right) / (h_right + L2_REG)
                - parent_score;
            if gain > best_gain {
                best_gain = gain;
                best_feat = feat;
                best_thr = 0.5 * (pairs[pos].0 + pairs[pos + 1].0);
            }
        }
    }

    if best_gain <= 1e-6 {
        return my_idx;
    }

    let mut left_idx = Vec::new();
    let mut right_idx = Vec::new();
    for &i in indices {
        if x[i][best_feat] <= best_thr {
            left_idx.push(i);
        } else {
            right_idx.push(i);
        }
    }

    if left_idx.len() < MIN_SAMPLES_LEAF || right_idx.len() < MIN_SAMPLES_LEAF {
        return my_idx;
    }

    let left_child = build_tree(x, grad, hess, &left_idx, depth + 1, nodes);
    let right_child = build_tree(x, grad, hess, &right_idx, depth + 1, nodes);

    nodes[my_idx] = TreeNode {
        value: leaf_val,
        feature_idx: best_feat,
        num_threshold: best_thr,
        missing_go_to_left: true,
        left: left_child,
        right: right_child,
        is_leaf: false,
    };
    my_idx
}

fn predict_tree(nodes: &[TreeNode], x: &[f64; N_FEATURES]) -> f64 {
    let mut idx = 0;
    while !nodes[idx].is_leaf {
        let n = &nodes[idx];
        idx = if x[n.feature_idx] <= n.num_threshold {
            n.left
        } else {
            n.right
        };
    }
    nodes[idx].value
}

fn roc_auc(probs: &[f64], y: &[u8]) -> f64 {
    let mut pairs: Vec<(f64, u8)> = probs.iter().copied().zip(y.iter().copied()).collect();
    pairs.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let pos = y.iter().filter(|&&v| v == 1).count() as f64;
    let neg = y.iter().filter(|&&v| v == 0).count() as f64;
    if pos == 0.0 || neg == 0.0 {
        return 0.5;
    }
    let mut tp = 0.0;
    let mut fp = 0.0;
    let mut prev_tp = 0.0;
    let mut prev_fp = 0.0;
    let mut area = 0.0;
    for (_, label) in pairs {
        if label == 1 {
            tp += 1.0;
        } else {
            fp += 1.0;
        }
        area += (fp - prev_fp) * (tp + prev_tp) * 0.5;
        prev_tp = tp;
        prev_fp = fp;
    }
    area / (pos * neg)
}

fn main() {
    let cfg = Config::from_env();
    let dry_run = std::env::args().any(|a| a == "--dry-run");
    let rows = generate_dataset();

    let data_path = cfg.backend_dir.join("ml/data/transactions.csv");
    if !dry_run {
        if let Some(p) = data_path.parent() {
            let _ = fs::create_dir_all(p);
        }
        let mut wtr = csv::Writer::from_path(&data_path).expect("write CSV");
        for r in &rows {
            wtr.serialize(r).expect("serialize row");
        }
        wtr.flush().expect("flush CSV");
        println!("wrote {} rows -> {}", rows.len(), data_path.display());
    }

    let x_all: Vec<[f64; N_FEATURES]> = rows
        .iter()
        .map(|r| {
            RawFeatures {
                is_new_payee: r.is_new_payee != 0,
                is_collect_request: r.is_collect_request != 0,
                amount: r.amount,
                user_median_amount: r.user_median_amount,
                amount_ratio: r.amount_ratio,
                payee_report_count: r.payee_report_count,
                mule_flag: r.mule_flag != 0,
                on_active_call: r.on_active_call != 0,
                local_hour: r.local_hour,
                is_odd_hour: r.is_odd_hour != 0,
                time_to_confirm_ms: r.time_to_confirm_ms,
            }
            .vectorize()
        })
        .collect();
    let y_all: Vec<u8> = rows.iter().map(|r| r.label).collect();

    // 60% fit, 20% val, 20% test
    let n_fit = (rows.len() as f64 * 0.6) as usize;
    let n_val = (rows.len() as f64 * 0.2) as usize;
    let fit_idx: Vec<usize> = (0..n_fit).collect();
    let val_idx: Vec<usize> = (n_fit..(n_fit + n_val)).collect();
    let te_idx: Vec<usize> = ((n_fit + n_val)..rows.len()).collect();

    let pos_rate = fit_idx.iter().filter(|&&i| y_all[i] == 1).count() as f64 / fit_idx.len() as f64;
    let baseline = (pos_rate / (1.0 - pos_rate)).ln();

    let mut raw_preds = vec![baseline; rows.len()];
    let mut trees = Vec::with_capacity(N_TREES);

    for _ in 0..N_TREES {
        let mut grad = vec![0.0; rows.len()];
        let mut hess = vec![0.0; rows.len()];
        for &i in &fit_idx {
            let p = 1.0 / (1.0 + (-raw_preds[i]).exp());
            grad[i] = p - (y_all[i] as f64);
            hess[i] = (p * (1.0 - p)).max(1e-6);
        }
        let mut nodes = Vec::new();
        build_tree(&x_all, &grad, &hess, &fit_idx, 0, &mut nodes);
        for i in 0..rows.len() {
            raw_preds[i] += predict_tree(&nodes, &x_all[i]);
        }
        trees.push(nodes);
    }

    let probs: Vec<f64> = raw_preds.iter().map(|&r| 1.0 / (1.0 + (-r).exp())).collect();

    // Tune thresholds on validation set
    let mut val_legit: Vec<f64> = val_idx
        .iter()
        .filter(|&&i| y_all[i] == 0)
        .map(|&i| probs[i])
        .collect();
    val_legit.sort_by(|a, b| a.partial_cmp(b).unwrap());

    let mut val_cands: Vec<f64> = val_idx.iter().map(|&i| probs[i]).collect();
    val_cands.sort_by(|a, b| a.partial_cmp(b).unwrap());

    let p_warn = val_cands
        .iter()
        .copied()
        .find(|&c| {
            let fp = val_legit.iter().filter(|&&l| l >= c).count() as f64 / val_legit.len() as f64;
            fp <= WARN_MAX_FPR
        })
        .unwrap_or(0.2);

    let p_hard = val_cands
        .iter()
        .copied()
        .find(|&c| {
            c >= p_warn && {
                let fp =
                    val_legit.iter().filter(|&&l| l > c).count() as f64 / val_legit.len() as f64;
                fp <= HARD_STOP_MAX_FPR
            }
        })
        .unwrap_or(0.5);

    // Evaluate on held-out test set
    let mut tp = 0usize;
    let mut fp = 0usize;
    let mut hard_tp = 0usize;
    let mut hard_fp = 0usize;
    let mut total_pos = 0usize;
    let mut total_neg = 0usize;
    let mut per_arch: BTreeMap<String, (usize, usize)> = BTreeMap::new();

    for &i in &te_idx {
        let s = to_score(probs[i], p_warn, p_hard);
        let d = decide(s, WARN_SCORE, HARD_STOP_SCORE);
        let flagged = d != Decision::Pass;
        let hard = d == Decision::HardStop;
        if y_all[i] == 1 {
            total_pos += 1;
            if flagged {
                tp += 1;
            }
            if hard {
                hard_tp += 1;
            }
        } else {
            total_neg += 1;
            if flagged {
                fp += 1;
            }
            if hard {
                hard_fp += 1;
            }
        }
        let entry = per_arch.entry(rows[i].archetype.clone()).or_insert((0, 0));
        entry.0 += 1;
        if flagged {
            entry.1 += 1;
        }
    }

    let te_probs: Vec<f64> = te_idx.iter().map(|&i| probs[i]).collect();
    let te_y: Vec<u8> = te_idx.iter().map(|&i| y_all[i]).collect();
    let auc = (roc_auc(&te_probs, &te_y) * 10000.0).round() / 10000.0;
    let catch_rate = (tp as f64 / total_pos.max(1) as f64 * 1000.0).round() / 1000.0;
    let fpr = (fp as f64 / total_neg.max(1) as f64 * 10000.0).round() / 10000.0;
    let precision = (tp as f64 / (tp + fp).max(1) as f64 * 1000.0).round() / 1000.0;

    println!("Rust GBDT trained ({N_TREES} trees, test={}): catch_rate={catch_rate} fpr={fpr} precision={precision} roc_auc={auc}", te_idx.len());
    println!("Thresholds: p_warn={p_warn:.6}, p_hard_stop={p_hard:.6}");

    if !dry_run {
        let _ = fs::create_dir_all(&cfg.artifacts_dir);
        let model = ExportedModel {
            baseline_prediction: baseline,
            n_features: N_FEATURES,
            trees,
        };
        fs::write(
            cfg.artifacts_dir.join("model.json"),
            serde_json::to_string(&model).expect("serialize model"),
        )
        .expect("write model.json");

        let th_json = serde_json::json!({
            "warn": WARN_SCORE,
            "hard_stop": HARD_STOP_SCORE,
            "p_warn": (p_warn * 1_000_000.0).round() / 1_000_000.0,
            "p_hard_stop": (p_hard * 1_000_000.0).round() / 1_000_000.0,
        });
        fs::write(
            cfg.artifacts_dir.join("thresholds.json"),
            serde_json::to_string_pretty(&th_json).unwrap() + "\n",
        )
        .expect("write thresholds.json");

        let mut arch_json = serde_json::Map::new();
        for (k, (n, flagged)) in per_arch {
            arch_json.insert(
                k,
                serde_json::json!({
                    "n": n,
                    "flagged_rate": ((flagged as f64 / n.max(1) as f64) * 1000.0).round() / 1000.0
                }),
            );
        }

        let metrics_json = serde_json::json!({
            "test_set_size": te_idx.len(),
            "catch_rate": catch_rate,
            "false_positive_rate": fpr,
            "precision": precision,
            "hard_stop_catch_rate": (hard_tp as f64 / total_pos.max(1) as f64 * 1000.0).round() / 1000.0,
            "hard_stop_false_positive_rate": (hard_fp as f64 / total_neg.max(1) as f64 * 10000.0).round() / 10000.0,
            "roc_auc": auc,
            "thresholds": th_json,
            "per_archetype_flag_rate": arch_json,
            "scope": "ML model only (behavioural features); LLM text reading and guardrails come on top at runtime",
            "data": "synthetic (train_ml, seed 42)",
            "model": "RustGradientBoostingClassifier",
            "features": FEATURE_ORDER,
            "trained_at": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
        });
        fs::write(
            cfg.artifacts_dir.join("metrics.json"),
            serde_json::to_string_pretty(&metrics_json).unwrap() + "\n",
        )
        .expect("write metrics.json");
        let _ = HashSet::<usize>::new();
        println!("artifacts written -> {}", cfg.artifacts_dir.display());
    }
}
