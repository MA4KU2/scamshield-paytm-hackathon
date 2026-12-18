# ScamShield Rust Backend

Pure Rust backend (`axum` + `tokio` + `rusqlite` + pure-Rust GBDT ML + `reqwest` LLM/TTS) implementing `docs/API_CONTRACT.md` (v1, frozen).

## Run it

```bash
cd backend
cp .env.example .env              # optional: add GROQ_API_KEY and/or OPENROUTER_API_KEY
cargo run --bin check_llm         # verifies LLM keys + configured models
cargo run --bin train_ml          # generates synthetic dataset, trains Rust GBDT, writes ml/artifacts/
cargo run --bin seed_db           # resets data/scamshield.db: demo users, history, mule accounts
cargo run --bin warm_demo_cache   # runs the 4 scenarios in en/hi/mr: caches LLM output + MP3s
cargo run --bin scamshield-server # starts HTTP server on http://0.0.0.0:8000
```

Run tests:
```bash
cargo test --offline
```

## Binaries

- `scamshield-server`: HTTP API server (`/api/v1/*`, `/static/audio/*`, and optional `frontend/dist` SPA fallback).
- `seed_db`: Resets and seeds `data/scamshield.db` with demo users, payment history, and mule accounts.
- `warm_demo_cache`: Executes all 4 scenarios across `en`, `hi`, and `mr` to populate `cache/llm/` and `static/audio/`.
- `train_ml`: Generates synthetic UPI transactions (`ml/data/transactions.csv`), trains the 120-tree Rust GBDT classifier, tunes `p_warn` / `p_hard_stop`, and writes `ml/artifacts/{model.json,thresholds.json,metrics.json}`.
- `check_llm`: Verifies configured LLM provider API keys and runs a sample classification & warning call.
- `eval_text_classifier`: Evaluates keyword fallback and LLM text classification on a JSONL dataset.

## Layout

```
Cargo.toml
src/
  lib.rs, main.rs, app.rs, config.rs, db.rs, demo_data.rs, errors.rs, ids.rs, schemas.rs, timeutil.rs
  routes/    payments · feedback · complaints · metrics · demo · health · checks
  engine/    features · model · calibration · llm · guardrails · scorer · mule · tts · templates
  bin/       seed_db · warm_demo_cache · check_llm · eval_text_classifier · train_ml
ml/artifacts/  model.json · metrics.json · thresholds.json
static/audio/  pre-generated MP3 voice warnings
cache/llm/     cached LLM JSON responses
tests/         contract_and_engine.rs
```
