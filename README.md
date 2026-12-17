# ScamShield

A UPI scam warning layer, built for the Paytm *Build for India* AI Hackathon (Mumbai, December 2026), theme "Trust as a product feature".

Before a UPI payment goes through, ScamShield scores it and, if it looks like a scam, shows a warning in English, Hindi or Marathi, with a spoken version and a cool-off timer. It never fully blocks a payment: the user can always continue after the warning.

Concept prototype. Not affiliated with Paytm, NPCI, any bank or any government portal. Complaints are drafts that the user submits themselves.

## How it works

- **ML risk model:** a gradient-boosted classifier trained on a synthetic set of 20,000 transactions. Its reasons come from Shapley values, so each warning says why.
- **LLM:** reads the payment note or shared message (Groq, with OpenRouter as backup) and writes the warning. Rule-based templates take over if the LLM is unavailable.
- **Guardrails:** a few rules that can only raise the score, for example for payees reported by several people (mule accounts).
- **Offline demo:** `DEMO_MODE` serves the 4 demo scenarios from a cache, so the demo works without internet.

Model metrics are measured on a held-out synthetic test set of 4,000 transactions. They are written to `backend/ml/artifacts/metrics.json` and shown in the app.

## Repository layout

| Folder | What it is |
|---|---|
| `backend/` | FastAPI service, ML model, LLM calls, SQLite. See `backend/README.md` and `backend/PRIVACY.md`. |
| `frontend/` | React + TypeScript web app, connected to the backend. |
| `docs/` | The frozen API contract (`API_CONTRACT.md`) and team handoff notes. |

## Run it

Backend (Python 3.11+):

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # add GROQ_API_KEY and/or OPENROUTER_API_KEY (optional)
python scripts/seed_db.py       # demo users, history and mule accounts
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Frontend (Node 20+), in a second terminal:

```bash
cd frontend
npm ci
npm run dev                     # http://localhost:5173
```

The frontend calls the backend on port 8000 of the same host it was opened from, so it also works from a phone on the same network. To use another address, set `VITE_API_URL` before `npm run dev` or `npm run build`. To open it from another device, add that origin to `CORS_ORIGINS` in `backend/.env`, for example `CORS_ORIGINS=http://192.168.1.10:5173`.

## Team

- Backend, ML and LLM pipeline: MA4KU2
- Frontend: VamshiBilla07 (original repo: https://github.com/VamshiBilla07/Nexora.sol)
