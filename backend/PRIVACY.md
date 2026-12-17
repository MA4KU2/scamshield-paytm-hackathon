# ScamShield: what we store and why

Written with India's Digital Personal Data Protection Act, 2023 (DPDP Act) in mind: collect only what
the purpose needs, store sensitive text only with consent, and say plainly what happens to it.
This is a hackathon prototype; all data in it is synthetic or demo data.

## Purpose

One purpose: **protect the user from payment scams**, and help them report one if it happens.
None of this data is used for marketing, credit decisions or profiling.

## What is stored (SQLite, `data/scamshield.db`)

| Data | Why it is needed | Notes |
|---|---|---|
| Payment check: user id, payee UPI ID and name, amount, send/collect, UPI note, time, on-call flag, time-to-confirm, language | To score the payment, show the user why, and keep evidence if they are defrauded | The payee UPI ID is also the key for spotting mule accounts |
| Feature vector, model score, LLM verdict, final score, decision, reasons, latency | Audit trail: every decision can be explained and checked later | The LLM verdict holds only the type, confidence and up to 4 short red flags (which may quote a few words of the message) |
| **Shared message** (SMS/WhatsApp text the user forwards) | Better evidence for a complaint | **Stored only if the user has consented** (`users.consent = 1`). Without consent it is used once for scoring and then discarded: the column stays empty |
| What the user did (cancelled / proceeded) | To measure whether warnings actually stop scams | |
| Feedback (scam / legit) | Reports against a payee feed the mule-account detector | One report per user per payee is counted, so one person cannot flag an account alone |
| Complaint drafts: the victim's statement, the draft, the evidence pack | So the user can come back to the complaint and track it | The draft is never sent anywhere by us. The user submits it themselves |
| Payment history (payee, amount, time) | "Have you paid this account before?" and the user's normal amount | Seeded demo data in the prototype |

## What is NOT stored

- No UPI PIN, ever. ScamShield runs *before* the PIN screen.
- No contacts, call audio, call numbers or SMS inbox. The prototype only sees an on-call yes/no flag,
  set by the demo controller.
- No location, device identifiers or bank account numbers.

## Who sees the data

- **The LLM provider** (Groq, or OpenRouter as a backup, which forwards to the model's host) receives the UPI note, shared message and payee name to classify scam text,
  and the victim's statement plus the transaction facts to draft a complaint. Nothing else, and no user id.
  Responses are cached on our side so the same text is not sent twice. Free tiers may have weaker
  data-retention terms than paid plans: check each provider's policy before using real user data.
- **Google Text-to-Speech (gTTS)** receives only the generic warning text, which contains no personal data.
- No one else. Nothing is filed with NPCI, banks, the police or cybercrime.gov.in by this service.

## Retention (proposed for production)

- Checks that passed: delete the free text after 30 days, keep only aggregates.
- Warned / stopped checks, reports and complaints: keep for 180 days, or as long as an open complaint needs them.
- The user can withdraw consent; stored shared messages are then deleted.
