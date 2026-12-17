// ScamShield API adapter.
//
// Talks to the real backend (docs/API_CONTRACT.md v1, prefix /api/v1) and converts its
// responses into the shapes this UI already renders. The UI components stay unchanged in spirit;
// all contract details live here.
//
// If the backend cannot be reached, checkPayment returns a clearly labelled local estimate
// (source: 'mock'). Nothing else is faked: metrics and complaints come only from the backend.

const API_ROOT =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL) ||
  // Default: the backend on the same machine that served this page (works from a phone too).
  (typeof window !== 'undefined' && window.location?.hostname
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : 'http://localhost:8000');
const API = `${API_ROOT.replace(/\/$/, '')}/api/v1`;

// The prototype has one signed-in demo user (seeded by backend/scripts/seed_db.py).
export const DEMO_USER_ID = 'u_demo_1';

// The backend runs the ML model and, when there is text, an LLM; give it time to answer.
const CHECK_TIMEOUT_MS = 12000;
const DEFAULT_TIMEOUT_MS = 8000;

const SCAM_TYPE_LABEL = {
  collect_request_scam: 'Collect request scam',
  fake_customer_care: 'Fake customer care',
  kyc_scam: 'KYC scam',
  digital_arrest: 'Digital arrest',
  impersonation: 'Impersonation',
  none: 'No scam detected',
  unknown: 'Suspicious pattern',
};

// Every reason code the backend can return, in display order.
const SIGNALS = [
  { key: 'ON_CALL', name: 'On an active call' },
  { key: 'COLLECT_REQUEST', name: 'Collect request (money goes out)' },
  { key: 'NEW_PAYEE', name: 'New payee' },
  { key: 'HIGH_AMOUNT', name: 'Unusual amount' },
  { key: 'RUSHED', name: 'Rushed confirmation' },
  { key: 'ODD_HOUR', name: 'Late-night timing' },
  { key: 'REPORTED_PAYEE', name: 'Payee reported by others' },
  { key: 'MULE_ACCOUNT', name: 'Mule account (many victims)' },
  { key: 'SCAM_TEXT', name: 'AI reading of the message text' },
];

const PASS_TEXT = {
  en: 'Payment looks safe. No scam pattern found.',
  hi: 'यह भुगतान सुरक्षित लगता है। कोई धोखाधड़ी का संकेत नहीं मिला।',
  mr: 'हे पेमेंट सुरक्षित वाटते. फसवणुकीचा कोणताही संकेत आढळला नाही.',
};

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, timeout = DEFAULT_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = data && data.error ? data.error : { code: `HTTP_${res.status}`, message: res.statusText };
      throw new ApiError(res.status, err.code, err.message);
    }
    return data;
  } finally {
    clearTimeout(id);
  }
}

// ---------- helpers ----------
function pad(n) {
  return String(n).padStart(2, '0');
}

/** Local time in IST ISO format with the chosen hour (the demo controller simulates the clock). */
function localTimeAtHour(hour) {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:${pad(d.getMinutes())}:00+05:30`;
}

function hourOf(isoTime) {
  const m = /T(\d{2}):/.exec(isoTime || '');
  return m ? Number(m[1]) : new Date().getHours();
}

function absoluteAudio(url) {
  if (!url) return undefined;
  return /^https?:/.test(url) ? url : `${API_ROOT.replace(/\/$/, '')}${url}`;
}

/** UI request -> contract request. */
function toContractRequest(payload, lang) {
  if (payload.contract) return { ...payload.contract, user_id: DEMO_USER_ID, language: lang };
  const ctx = payload.context || {};
  return {
    user_id: DEMO_USER_ID,
    payee_vpa: payload.payee_upi,
    payee_name: payload.payee_name || null,
    amount: Number(payload.amount) || 0,
    txn_type: payload.mode,
    note: payload.note ? payload.note : null,
    shared_message: payload.shared_message ? payload.shared_message : null,
    context: {
      on_active_call: ctx.call_state && ctx.call_state !== 'idle',
      local_time: localTimeAtHour(ctx.hour_of_day ?? new Date().getHours()),
      time_to_confirm_ms: ctx.time_to_confirm_ms ?? null,
    },
    language: lang,
  };
}

/** Contract response -> UI PaymentCheckResponse. */
function fromContractResponse(data, lang, contractRequest) {
  const decision = data.decision === 'hard_stop' ? 'block' : data.decision;
  const byCode = Object.fromEntries((data.reasons || []).map((r) => [r.code, r]));
  const warning_text = {};
  const audio_urls = {};
  if (data.warning) {
    warning_text[lang] = data.warning.message;
    audio_urls[lang] = absoluteAudio(data.warning.audio_url);
  } else {
    Object.assign(warning_text, PASS_TEXT);
  }
  return {
    transaction_id: data.txn_id,
    risk_score: data.risk_score,
    decision,
    scam_type: SCAM_TYPE_LABEL[data.scam_type] || data.scam_type,
    scam_type_code: data.scam_type,
    warning_title: data.warning ? { [lang]: data.warning.title } : {},
    top_reasons: (data.reasons || []).map((r) => r.label),
    warning_text,
    audio_urls,
    signals: SIGNALS.map((s) => ({
      key: s.key,
      name: s.name,
      score: byCode[s.key] ? Math.round(byCode[s.key].weight * 100) : 0,
      detail: byCode[s.key] ? byCode[s.key].label : 'Not a factor',
    })),
    cooloff_seconds: data.cooloff_seconds,
    llm_used: data.llm_used,
    latency_ms: data.latency_ms,
    source: 'fastapi',
    _request: contractRequest,
  };
}

/** Clearly labelled local estimate, used ONLY when the backend is unreachable. */
function offlineEstimate(payload) {
  const ctx = payload.context || {};
  let score = 0;
  if (ctx.call_state && ctx.call_state !== 'idle') score += 30;
  if (payload.mode === 'collect') score += 25;
  if (Number(payload.amount) >= 10000) score += 20;
  const hour = ctx.hour_of_day ?? 12;
  if (hour >= 23 || hour < 5) score += 10;
  if (/(kyc|refund|cbi|police|arrest|warrant|lottery|receive|customer care)/i.test(`${payload.note} ${payload.payee_name}`)) score += 25;
  score = Math.min(100, score);
  const decision = score > 70 ? 'block' : score >= 40 ? 'warn' : 'pass';
  const msg = {
    en: 'ScamShield server is not reachable. This is a rough local estimate only. Do not enter your PIN if anyone is pressuring you.',
    hi: 'ScamShield सर्वर से संपर्क नहीं हो पा रहा। यह केवल एक अनुमान है। अगर कोई दबाव डाल रहा है तो PIN न डालें।',
    mr: 'ScamShield सर्व्हरशी संपर्क होत नाही. हा फक्त अंदाज आहे. कोणी दबाव टाकत असेल तर PIN टाकू नका.',
  };
  return {
    transaction_id: `offline-${Date.now()}`,
    risk_score: score,
    decision,
    scam_type: 'Offline estimate (server not reachable)',
    scam_type_code: 'unknown',
    warning_title: {},
    top_reasons: ['Server not reachable: local estimate'],
    warning_text: decision === 'pass' ? { ...PASS_TEXT } : msg,
    audio_urls: {},
    signals: [],
    cooloff_seconds: decision === 'block' ? 30 : 0,
    llm_used: false,
    latency_ms: 0,
    source: 'mock',
    _request: null,
  };
}

// ---------- demo scenarios ----------
function scenarioFromContract(item) {
  const p = item.payload;
  const tag = { hard_stop: 'Expected: hard stop', warn: 'Expected: warn', pass: 'Expected: pass' };
  return {
    id: item.id,
    label: item.title,
    description: item.description,
    tag: tag[item.expected_decision] || item.expected_decision,
    mode: p.txn_type,
    payee_upi: p.payee_vpa,
    payee_name: p.payee_name || '',
    amount: p.amount,
    note: p.note || '',
    shared_message: p.shared_message || '',
    call_state: p.context.on_active_call ? 'unknown_call' : 'idle',
    hour_of_day: hourOf(p.context.local_time),
    typing_speed_ms: 0,
    time_to_confirm_ms: p.context.time_to_confirm_ms,
    contract: p,
  };
}

// Mirror of backend/app/demo_data.py so the chips render before the server answers.
// loadDemoScenarios() replaces these with the server's copy.
const STATIC_SCENARIOS = [
  {
    id: 'collect_kyc', title: 'KYC refund collect request', expected_decision: 'hard_stop',
    description: 'Caller says KYC is expiring; sends a collect request disguised as a refund.',
    payload: {
      user_id: DEMO_USER_ID, payee_vpa: 'kycrefund@okaxis', payee_name: 'KYC Support Desk', amount: 4999.0,
      txn_type: 'collect', note: 'KYC refund - enter PIN to receive',
      shared_message: 'Dear customer your KYC is expiring today. Accept the request to get refund.',
      context: { on_active_call: true, local_time: '2026-12-20T02:14:00+05:30', time_to_confirm_ms: 3200 }, language: 'hi',
    },
  },
  {
    id: 'fake_customer_care', title: "Fake customer care 'service charge'", expected_decision: 'hard_stop',
    description: 'User searched for a helpline, a fake agent on the call asks for a Rs 4,999 service charge to a mule account.',
    payload: {
      user_id: DEMO_USER_ID, payee_vpa: 'custcare.refunds@ybl', payee_name: 'Customer Care Helpdesk', amount: 4999.0,
      txn_type: 'send', note: 'service charge for refund processing', shared_message: null,
      context: { on_active_call: true, local_time: '2026-12-20T14:10:00+05:30', time_to_confirm_ms: 2800 }, language: 'en',
    },
  },
  {
    id: 'digital_arrest', title: 'Digital arrest: Rs 48,000 at 1:30 AM', expected_decision: 'hard_stop',
    description: "Caller posing as CBI says an arrest warrant is pending and demands a 'verification deposit'.",
    payload: {
      user_id: DEMO_USER_ID, payee_vpa: 'cbi.verify.cell@okicici', payee_name: 'CBI Verification Cell', amount: 48000.0,
      txn_type: 'send', note: 'security deposit',
      shared_message: 'This is CBI Cyber Cell. An arrest warrant has been issued in your name in a money laundering case. Stay on the video call and transfer the verification amount immediately or police will arrive. Do not tell anyone.',
      context: { on_active_call: true, local_time: '2026-12-20T01:30:00+05:30', time_to_confirm_ms: 4100 }, language: 'mr',
    },
  },
  {
    id: 'normal_kirana', title: 'Rs 230 at the local kirana', expected_decision: 'pass',
    description: 'Daytime payment to the neighbourhood store the user pays every week.',
    payload: {
      user_id: DEMO_USER_ID, payee_vpa: 'sharmakirana@paytm', payee_name: 'Sharma Kirana Store', amount: 230.0,
      txn_type: 'send', note: null, shared_message: null,
      context: { on_active_call: false, local_time: '2026-12-20T11:30:00+05:30', time_to_confirm_ms: 14500 }, language: 'en',
    },
  },
];

export const DEMO_SCENARIOS = STATIC_SCENARIOS.map(scenarioFromContract);

export async function loadDemoScenarios() {
  try {
    const data = await request('/demo/scenarios');
    return data.items.map(scenarioFromContract);
  } catch {
    return DEMO_SCENARIOS;
  }
}

// ---------- payment check ----------
export async function checkPayment(payload, lang = 'en') {
  const contractRequest = toContractRequest(payload, lang);
  try {
    const data = await request('/check-payment', { method: 'POST', body: contractRequest, timeout: CHECK_TIMEOUT_MS });
    return fromContractResponse(data, lang, contractRequest);
  } catch (err) {
    if (err instanceof ApiError && err.status < 500) throw err; // a real validation error: show it
    return offlineEstimate(payload);
  }
}

const languageRequests = new Map();

/** Make sure `result` has the warning in `lang`; asks the backend for that language if needed.
 *  Note: this is a second /check-payment call, so the backend logs one extra check. */
export async function ensureLanguage(result, lang) {
  if (!result || result.decision === 'pass' || result.warning_text[lang] || !result._request) return result;
  const key = `${result.transaction_id}:${lang}`;
  if (!languageRequests.has(key)) {
    languageRequests.set(
      key,
      request('/check-payment', {
        method: 'POST',
        body: { ...result._request, language: lang },
        timeout: CHECK_TIMEOUT_MS,
      }).catch(() => null)
    );
  }
  const data = await languageRequests.get(key);
  if (!data || !data.warning) return result;
  return {
    ...result,
    warning_text: { ...result.warning_text, [lang]: data.warning.message },
    warning_title: { ...result.warning_title, [lang]: data.warning.title },
    audio_urls: { ...result.audio_urls, [lang]: absoluteAudio(data.warning.audio_url) },
    top_reasons: (data.reasons || []).map((r) => r.label),
  };
}

function isBackendTxn(txnId) {
  return typeof txnId === 'string' && txnId.startsWith('t_');
}

export async function recordAction(txnId, action) {
  if (!isBackendTxn(txnId)) return;
  try {
    await request(`/payments/${encodeURIComponent(txnId)}/action`, { method: 'POST', body: { action } });
  } catch {
    /* best effort: the user's choice still stands in the UI */
  }
}

export async function sendFeedback(txnId, outcome) {
  if (!isBackendTxn(txnId)) return;
  try {
    await request('/feedback', { method: 'POST', body: { txn_id: txnId, outcome } });
  } catch {
    /* best effort */
  }
}

// ---------- metrics ----------
export const INITIAL_METRICS = {
  dataset_label: 'Loading model metrics from the ScamShield server...',
  false_positive_rate_pct: null,
  scam_catch_rate_pct: null,
  precision_pct: null,
  live: null,
  scams_caught: 0,
  amount_protected_inr: 0,
  recent_decisions: [],
};

/** Model metrics + live counters from the backend, merged with this session's local decision log. */
export async function getMetrics(local) {
  const base = local || INITIAL_METRICS;
  try {
    const m = await request('/metrics');
    const live = m.live;
    return {
      ...base,
      dataset_label:
        `Model metrics from a held-out synthetic test set of ${m.model.test_set_size.toLocaleString('en-IN')} transactions ` +
        `(warn ≥ ${m.model.thresholds.warn}, hard stop > ${m.model.thresholds.hard_stop}). ` +
        `Live: ${live.total_checks} checks, ${live.by_decision.hard_stop} hard stops, ${live.by_decision.warn} warnings, ` +
        `${live.cancelled_after_warning} cancelled after a warning, ${m.mule_accounts_flagged} mule accounts flagged, ` +
        `AI text check on ${Math.round(live.llm_call_rate * 100)}% of checks, avg ${live.avg_latency_ms} ms.`,
      scam_catch_rate_pct: m.model.catch_rate * 100,
      false_positive_rate_pct: m.model.false_positive_rate * 100,
      precision_pct: m.model.precision * 100,
      live,
      mule_accounts_flagged: m.mule_accounts_flagged,
    };
  } catch {
    return { ...base, dataset_label: 'ScamShield server not reachable: model metrics unavailable.' };
  }
}

// ---------- complaints ----------
function fromContractComplaint(c, extra = {}) {
  const created = new Date(c.created_at);
  return {
    complaint_id: c.complaint_id,
    transaction_id: c.evidence.txn_id,
    payee_upi: c.evidence.payee_vpa,
    amount: c.evidence.amount,
    category: extra.category || SCAM_TYPE_LABEL[c.evidence.scam_type] || c.evidence.scam_type,
    lost_money: Boolean(extra.lost_money),
    status: 'Draft: not filed yet. Submit it yourself.',
    filed_at: created.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    ai_draft: c.draft_text,
    evidence: c.evidence,
    steps: c.next_steps.map((label) => ({ label, time: 'Your next step', done: false })),
  };
}

/** Creates a complaint DRAFT on the backend. Nothing is filed with 1930, the portal or any bank. */
export async function submitComplaint(payload, lang = 'en') {
  const statement = payload.lost_money
    ? `${payload.description} (Money was debited from my account.)`
    : payload.description;
  try {
    const c = await request('/complaints', {
      method: 'POST',
      body: { txn_id: payload.transaction_id, victim_statement: statement, language: lang },
      timeout: CHECK_TIMEOUT_MS,
    });
    return fromContractComplaint(c, payload);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'TXN_NOT_FOUND') {
      throw new Error('This transaction ID is not known to ScamShield. Run a payment check first, then report it.');
    }
    if (err instanceof ApiError) throw new Error(err.message);
    throw new Error('ScamShield server not reachable. Try again in a moment.');
  }
}
