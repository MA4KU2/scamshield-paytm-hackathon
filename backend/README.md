# ScamShield backend

FastAPI + scikit-learn + an LLM (Groq / OpenRouter free tiers; Claude optional). Implements `docs/API_CONTRACT.md` (v1, frozen) exactly.
Built for the Paytm Build for India AI Hackathon, Mumbai, 20 Dec 2026 (theme 7: *Trust as a product feature*).

Just before a user enters their UPI PIN, ScamShield scores the payment for scam risk. If the payment
looks risky, it stops the user with a warning in their own language (text + voice) and a cool-off
timer. After a fraud, it drafts the complaint and the evidence pack.

## Run it

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env              # add GROQ_API_KEY and/or OPENROUTER_API_KEY
python scripts/check_llm.py       # verifies keys + model names, makes one test call

python ml/train.py                # generates synthetic data, trains, writes ml/artifacts/
python scripts/seed_db.py         # resets data/scamshield.db: demo users, history, mule accounts
python scripts/warm_demo_cache.py # runs the 4 scenarios in en/hi/mr: caches LLM output + MP3s
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Open http://localhost:8000/docs for the interactive API. Tests: `pytest -q` (offline, throwaway DB).

**Before the demo:** run `warm_demo_cache.py` once *with internet and the LLM keys*, then the demo
works with Wi-Fi off. Re-run `seed_db.py` to reset the live counters and demo state.

## The pipeline (`app/engine/scorer.py`)

```
request
 → features.py   7 behavioural signals from the request + SQLite (payee history, reports, mule flag, median amount)
 → model.py      HistGradientBoosting → p_scam → calibrated risk score (tuned cut points land on 40 / 70)
 → llm.py        if there is a note / shared message, or the model is unsure (40-70):
                 the LLM reads the text → {is_scam_text, scam_type, confidence, red_flags}
                 final = 0.6 × model_score + 0.4 × (confidence × 100 if scam text else 0)
 → guardrails.py can only RAISE: mule payee → ≥ 75; collect request whose text promises money → ≥ 80
 → decision      < 40 pass · 40-70 warn · > 70 hard_stop (30 s cool-off; the user may still proceed)
 → llm.py        the LLM writes the title + message in en / hi / mr (fallback: templates.py)
 → tts.py        gTTS MP3, cached by hash(text, language)
 → db.py         every check, feature vector, score, LLM verdict, guardrail and latency is logged
```

**Features:** `is_new_payee`, `is_collect_request`, `amount_ratio` (amount ÷ user's median, log),
`payee_report_count` (+ `mule_flag`), `on_active_call`, `is_odd_hour` (23:00-05:00), `time_to_confirm_ms` (log).

**Reasons:** exact Shapley values of the model (8 features → 256 coalitions in one batched predict, ~3 ms)
against a "nothing suspicious" baseline transaction, plus `SCAM_TEXT` from the LLM's verdict. Max 4, labelled
in the user's language.

**Mule detector (`mule.py`):** flags a payee after ≥ 3 distinct reporters in 30 days, or ≥ 5 distinct
first-time payers with payments scored ≥ 70 in 24 h. Re-checked on every `scam` feedback and every high-score check.

## Where the AI is core

Remove the AI and nothing useful is left:

- **The risk score is a trained model**, not hand-written rules. Its thresholds are *tuned* on validation data
  (warn = 3% false-positive operating point, hard_stop = 1%) and its metrics come from a held-out test set.
- **The LLM reads the scam text**: "KYC refund, enter PIN to receive", "CBI arrest warrant", and messages in
  Hindi or Marathi. No feature can do that.
- **The LLM writes the intervention**: a short, plain-language warning in the user's language that says exactly
  what will happen ("money will LEAVE your account").
- **The LLM drafts the complaint** for cybercrime.gov.in from the logged evidence and the victim's own words.
- Rules are only 2 guardrails that can raise a score, never lower it.

## LLM providers

| Provider | Why | Default model (change in `.env`) |
|---|---|---|
| Groq (primary) | free tier, very fast: fits the 4 s budget | `llama-3.3-70b-versatile` |
| OpenRouter (backup) | free `:free` models; used when Groq rate-limits or fails | `google/gemma-4-31b-it:free` |
| Anthropic Claude (optional) | best quality if you have credits: add `anthropic` to `LLM_PROVIDERS` | `claude-haiku-5-5` |

Both free providers use the OpenAI-compatible chat API with JSON mode and `temperature 0`; replies are validated
with Pydantic. Free model lists change often: `python scripts/check_llm.py` shows what your keys can use.
Voice stays on gTTS (free, supports Hindi and Marathi).

## Model metrics (held-out synthetic test set, `ml/artifacts/metrics.json`)

| | value |
|---|---|
| test set | 4,000 transactions (15% scam) |
| catch rate (warn or hard_stop) | 90.0% |
| false-positive rate | 2.6% |
| precision | 85.9% |
| ROC AUC | 0.979 |
| hard_stop catch rate / FPR | 85.0% / 1.0% |

These are **ML-model-only** numbers on behavioural features. The LLM's text reading and the guardrails are added
on top at runtime. Weakest area: "low-signal" scams that look like ordinary payments (39% caught). This is
deliberate and honest. `GET /api/v1/metrics` serves these numbers from the artifact file; nothing is hard-coded.

## Offline / DEMO_MODE

- LLM outputs are cached on disk (`cache/llm/`, hash of inputs, independent of provider). Cache is read first;
  providers are called only on a miss, in `LLM_PROVIDERS` order (default Groq, then OpenRouter), within one 4 s
  budget and with no retries. A 429 on a free tier skips that provider for 20 s. Only real LLM output is cached.
- If the API is unreachable, the LLM is skipped for 60 s, so payment checks stay at ~20 ms instead of waiting
  on timeouts.
- Fallbacks: keyword heuristic for text, `templates.py` for warnings and complaints, `audio_url: null` when
  there is no cached MP3 and no network.
- Verified: all 4 scenarios × 3 languages give the expected decision inside a network namespace with **no
  network at all** (`unshare -rn`), with pre-generated audio served.

## Layout

```
app/main.py, config.py, db.py, schemas.py (contract models), errors.py (contract error shape)
app/routers/   payments · feedback · complaints · metrics · demo · health
app/engine/    features · model · calibration · llm · guardrails · scorer · mule · tts · templates
ml/            generate_data.py · train.py · artifacts/ (model.joblib, metrics.json, thresholds.json)
scripts/       seed_db.py · warm_demo_cache.py · eval_text_classifier.py
tests/         contract shape, 4 scenarios × 3 languages determinism, guardrails, mule, privacy, latency
```

## Known limitations (say these in the pitch)

- **Synthetic data.** The model is trained on generated transactions shaped after public descriptions of
  Indian UPI scams. Real metrics need real labelled data from a pilot.
- **Call state is simulated.** `on_active_call` is set by the demo controller. In production it would come from
  the native app's telephony state, with user consent.
- **Complaints are drafts.** The user submits them at cybercrime.gov.in / 1930 themselves. Nothing is filed
  automatically, and there is **no integration with NPCI, banks or government portals**: all of that is mocked.
- **We never block a payment.** The maximum is `hard_stop`: a warning plus a cool-off, after which the user may proceed.
- Hindi and Marathi fallback text in `app/engine/templates.py` is machine-drafted and marked
  `# TODO: native speaker review`.
- Live LLM output quality has not been measured on a labelled text set yet:
  `scripts/eval_text_classifier.py` does that once a set exists.
- Mule flags are sticky (no un-flagging flow); production would need human review and appeals.

See `PRIVACY.md` for what is stored and why.
