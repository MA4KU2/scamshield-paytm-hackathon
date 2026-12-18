# ScamShield — Team Handoff Pack

Paytm Build for India AI Hackathon – Mumbai, **20 Dec 2026**
Hackathon page: https://devsemble.com/hackathons/paytm-build-for-india-ai-hackathon-mumbai-by-paytm
Theme: **7. Cross-Cutting Plays → Trust as a product feature**

## What's in this pack

| File | Who uses it |
|---|---|
| `API_CONTRACT.md` | **Both.** The frozen interface. Put it in the repo at `docs/API_CONTRACT.md`. |
| `BACKEND_PROMPT.md` | The coding agent building the backend (FastAPI + ML + LLM). |
| `FRONTEND_PROMPT.md` | The teammate (or their agent) building the React PWA. |

## How to kick off (tonight)

1. Create one repo: `scamshield/` with `backend/`, `frontend/`, `docs/`.
2. Copy `API_CONTRACT.md` into `docs/`. Commit. **From now on the contract changes only if both of you agree.**
3. Backend: open the repo in your coding agent and paste `BACKEND_PROMPT.md` as the task.
4. Frontend: the teammate pastes `FRONTEND_PROMPT.md` into their agent and starts with MSW mocks.
5. Branches: `backend/*` and `frontend/*`, merged to `main` at each checkpoint below.

## Workflow and checkpoints

| When | Backend | Frontend | Sync check |
|---|---|---|---|
| **Dec 17 night** | M1: all endpoints return stub data | F1: scaffold + mocks | Frontend hits real stub server once |
| **Dec 18** | M2–M3: model trained, real scoring | F2–F3: pay screen, Scam Shield modal, demo controller | Run 4 scenarios end to end with stubbed LLM |
| **Dec 19 morning** | M4–M5: LLM, voice, offline demo mode | F4: on real backend | **Full demo with Wi-Fi OFF** |
| **Dec 19 evening** | M6: metrics, README | F5–F6: complaints, metrics, PWA on phone | Rehearse the demo twice, time it |
| **Dec 20** | Pitch. No new features. Only bug fixes. | | |

## Non-negotiables (judges will check these)
- AI is the core: **ML model scores, LLM reads scam text and writes the warning.** Rules are only guardrails.
- We never fully block a payment. The maximum is a hard stop with a cool-off.
- Call state is **simulated** in the prototype. Say so in the pitch; in production it runs inside the native app with consent.
- Complaints are **drafts** the user submits. Nothing is auto-filed to any government system.
- Metrics come from the real test set. Nothing is hard-coded.
- Native speakers check the Hindi and Marathi warnings before demo day.

## Still to do outside the build
- Confirm registration (it closed 17 Dec) and the pitch-form deadline. Only the team lead can submit.
- Write the one-page idea submission. **That decides shortlisting, not the code.**
- Case study: customer and problem, market, why Paytm, regulatory route, business case, risks, 30–60 day pilot with one metric.
