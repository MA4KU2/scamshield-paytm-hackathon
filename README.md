# Paytm ScamShield — UPI Fraud Protection PWA

> Concept prototype, not affiliated with Paytm.

Real-time UPI social-engineering defense built as a mobile-first React PWA that pairs with a FastAPI backend. ScamShield intercepts risky transfers **before money leaves the account** using behavioral context, 7 weighted fraud signals, a 30-second cool-off timer, Hindi/Marathi/English voice warnings, and mock 1930 cybercrime reporting.

## Architecture

- **Frontend (`frontend/`):** React 19 + TypeScript + PWA (`manifest.webmanifest`, `sw.js`)
  - **Pay & Protect:** UPI Send / Collect flow, live Context Collector (`call_state`, `hour_of_day`, `typing_speed_ms`), 4 demo scenarios, 7-signal breakdown, and DPDP Act first-launch consent modal.
  - **ScamShield Modal:** 30-second cool-off countdown, **Call family** action, **Cancel & stay safe**, and `speechSynthesis` voice warnings in English, Hindi (`hi-IN`), and Marathi (`mr-IN`) with Replay & Mute controls.
  - **1930 Tracker:** Prefilled fraud complaint form (`Did you lose money?` toggle, UPI validation), 5-step mock 1930 timeline, and AI-drafted complaint copy-box.
  - **Live Metrics:** Simulated 360-transaction benchmark (60 scam / 300 normal), Scam catch rate (`95.0%`), False-positive rate (`1.7%`), With-shield vs without-shield comparison, and auto-updating decision log (`>70 block | 40–70 warn | <40 pass`).
- **Backend Integration (`VITE_API_URL`):**
  - `POST /check-payment`
  - `GET /metrics`
  - `POST /complaint`
  - Automatic 2.5s timeout fallback to built-in mock responses so the demo works offline or with the backend off.

## Demo Scenarios

1. **Digital Arrest Call** (`88 · Block`) — ₹48,500 on an active unknown call to `cbi.verify.dept@okaxis`
2. **OLX QR Collect Trap** (`97 · Block`) — ₹12,000 incoming Collect Request while screen sharing
3. **KYC Update Urgency** (`58 · Warn`) — ₹4,999 FASTag KYC fee on an unknown call
4. **Local Kirana Store** (`12 · Pass`) — ₹185 verified merchant payment (clears with no modal)

## Local Development

```bash
cd frontend
npm install
npm run dev
```

Set `VITE_API_URL=http://localhost:8000` (see `frontend/.env.example`) to point to your FastAPI backend.

## Limitations (Hackathon Prototype)

- Device call-state and screen-share signals are simulated in the browser; production requires opt-in OS/telephony APIs under DPDP Act consent.
- 1930 Cybercrime Portal filing and family notifications are mocked for demonstration.
