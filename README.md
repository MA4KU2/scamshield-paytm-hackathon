# Paytm ScamShield — UPI Fraud Protection PWA

> Concept prototype, not affiliated with Paytm.

Real-time UPI social-engineering defense built as a mobile-first React PWA backed by a **100% pure Rust** (`axum` + `rusqlite` + pure-Rust GBDT ML & Shapley engine + LLM/TTS pipeline) backend. ScamShield intercepts risky transfers **before money leaves the account** using behavioral context, ML + Shapley risk attribution, LLM scam-text reading, guardrails, a 30-second cool-off timer, Hindi/Marathi/English voice warnings, and 1930 cybercrime complaint drafting.

## Architecture

- **Backend (`backend/` — Pure Rust):**
  - **Web Server (`scamshield-server`):** `axum` + `tokio` + `tower-http` implementing `docs/API_CONTRACT.md` (`/api/v1/*` and `/static/audio/*`), plus optional static serving of `frontend/dist`.
  - **ML & Shapley Engine (`src/engine/model.rs`, `src/bin/train_ml.rs`):** Pure-Rust Gradient Boosted Decision Tree (`RustGradientBoostingClassifier`, 120 trees, `0.9807` ROC AUC on 4,000 held-out test transactions) with exact 256-coalition Shapley attribution.
  - **LLM + Voice (`src/engine/llm.rs`, `src/engine/tts.rs`):** `reqwest` provider chain (Groq -> OpenRouter -> Anthropic) with disk caching (`cache/llm/`), keyword/template fallbacks, and gTTS `.mp3` caching (`static/audio/`).
  - **Persistence & Mule Graph (`src/db.rs`, `src/engine/mule.rs`):** Embedded `rusqlite` (bundled SQLite WAL) storing checks, DPDP-consent-gated `shared_message`, actions, feedback reports, mule flags, and 1930 complaint drafts.
- **Frontend (`frontend/` — React 19 + TypeScript PWA):**
  - **Pay & Protect:** UPI Send / Collect flow, live Context Collector (`call_state`, `hour_of_day`, `typing_speed_ms`, optional `shared_message`), 4 demo scenarios synced from `/api/v1/demo/scenarios`, Shapley/signal breakdown, and DPDP Act consent modal synced to `/api/v1/consent`.
  - **ScamShield Modal:** 30-second cool-off countdown on `hard_stop` (immediate proceed on `warn`), **Call family** action, **Cancel & stay safe**, and voice warnings in English, Hindi (`hi-IN`), and Marathi (`mr-IN`) with live localization (`/api/v1/checks/{txn_id}/warning`), MP3 / `speechSynthesis` playback, Replay & Mute controls.
  - **1930 Tracker:** Prefilled fraud complaint form (`Did you lose money?` toggle, UPI validation), live `/api/v1/complaints` drafting & history loading, and copyable cybercrime.gov.in draft.
  - **Live Metrics:** Live SQLite telemetry + ML held-out benchmark from `GET /api/v1/metrics` and `GET /api/v1/checks`, with Scam/Legit feedback reporting (`POST /api/v1/feedback`).

## Local Development

### 1. Run the Rust Backend
```bash
cd backend
cp .env.example .env            # optional: add GROQ_API_KEY and/or OPENROUTER_API_KEY
cargo run --bin seed_db         # initialize/reset SQLite demo DB
cargo run --bin scamshield-server
```
Backend listens on `http://localhost:8000` (and serves `frontend/dist` automatically if built).

### 2. Run the Frontend PWA
```bash
cd frontend
npm install
npm run dev
```
Frontend dev server listens on `http://localhost:5173` and proxies `/api` and `/static` to `http://localhost:8000`.

## Production Deployment

### Option A: Single-Container Docker (`Dockerfile`)
Builds both `frontend/dist` and the release Rust `scamshield-server` binary:
```bash
docker build -t scamshield .
docker run -p 8000:8000 -v scamshield_data:/app/backend/data scamshield
```
Deploy this container to Railway, Fly.io, Render, or Cloud Run. Set `CORS_ORIGINS=https://*.vercel.app` (or your custom domain) if serving the frontend separately on Vercel.

### Option B: Vercel (Frontend PWA) + Dockerized Rust Backend
1. Deploy the Docker container (Option A) and note its public HTTPS URL (e.g. `https://scamshield-api.fly.dev`).
2. In Vercel project settings, set `VITE_API_URL` to your Rust backend URL (or add `/api/(.*)` and `/static/(.*)` proxy rewrites in `vercel.json`), and set `CORS_ORIGINS=https://*.vercel.app` on the Rust backend.
3. Deploy the repository root to Vercel (`vercel --prod` or via Git integration); `vercel.json` builds `frontend/dist`.
