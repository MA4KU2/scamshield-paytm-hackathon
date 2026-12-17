import type {
  DemoScenario,
  FraudComplaintRecord,
  FraudComplaintRequest,
  MetricsResponse,
  PaymentCheckRequest,
  PaymentCheckResponse,
  SignalDetail,
} from '../types/scamshield';

const DEFAULT_API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'scam-digital-arrest',
    label: 'Digital Arrest Call',
    tag: 'Scam · >70 Block',
    mode: 'send',
    payee_upi: 'cbi.verify.dept@okaxis',
    payee_name: 'Inspector R. Deshmukh',
    amount: 48500,
    note: 'Case clearance security deposit',
    call_state: 'unknown_call',
    hour_of_day: 23,
    typing_speed_ms: 85,
  },
  {
    id: 'scam-olx-collect',
    label: 'OLX QR Collect Trap',
    tag: 'Scam · >70 Block',
    mode: 'collect',
    payee_upi: 'army.canteen.sale99@ybl',
    payee_name: 'Vikram Singh (Buyer)',
    amount: 12000,
    note: 'Receive advance for sofa set',
    call_state: 'screen_share',
    hour_of_day: 19,
    typing_speed_ms: 95,
  },
  {
    id: 'scam-kyc-warn',
    label: 'KYC Update Urgency',
    tag: 'Scam · 40–70 Warn',
    mode: 'send',
    payee_upi: 'fastag.kyc.help@paytm',
    payee_name: 'KYC Desk Support',
    amount: 4999,
    note: 'Account reactivation fee',
    call_state: 'unknown_call',
    hour_of_day: 21,
    typing_speed_ms: 140,
  },
  {
    id: 'normal-kirana',
    label: 'Local Kirana Store',
    tag: 'Normal · <40 Pass',
    mode: 'send',
    payee_upi: 'sharma.kirana@paytm',
    payee_name: 'Sharma General Store',
    amount: 185,
    note: 'Milk and groceries',
    call_state: 'idle',
    hour_of_day: 17,
    typing_speed_ms: 260,
  },
];

function evaluateLocalSimulation(req: PaymentCheckRequest): PaymentCheckResponse {
  const signals: SignalDetail[] = [];

  const callScore =
    req.context.call_state === 'screen_share'
      ? 32
      : req.context.call_state === 'unknown_call'
      ? 26
      : 0;
  signals.push({
    key: 'call_state',
    name: 'Active call & screen share',
    score: callScore,
    detail:
      req.context.call_state === 'idle'
        ? 'No active call detected'
        : req.context.call_state === 'screen_share'
        ? 'Screen sharing active during payment'
        : 'Unknown caller on active voice call',
  });

  const collectScore = req.mode === 'collect' ? 18 : 0;
  signals.push({
    key: 'collect_request_risk',
    name: 'Collect request direction',
    score: collectScore,
    detail: req.mode === 'collect' ? 'Incoming collect request (money leaves your account)' : 'Outbound send flow',
  });

  const amountScore = req.amount >= 25000 ? 18 : req.amount >= 4000 ? 10 : 2;
  signals.push({
    key: 'amount_anomaly',
    name: 'Amount anomaly',
    score: amountScore,
    detail: `₹${req.amount.toLocaleString('en-IN')} transaction size`,
  });

  const suspiciousKeywords = /(kyc|verify|cbi|police|case|clearance|reactivat|lottery|refund|army|receive)/i;
  const repScore = suspiciousKeywords.test(`${req.payee_upi} ${req.payee_name} ${req.note}`) ? 20 : 2;
  signals.push({
    key: 'payee_reputation',
    name: 'Payee & intent reputation',
    score: repScore,
    detail: repScore > 10 ? 'Matches high-risk impersonation pattern' : 'No prior fraud reports',
  });

  const lateHour = req.context.hour_of_day >= 22 || req.context.hour_of_day <= 5;
  const timeScore = lateHour ? 8 : 1;
  signals.push({
    key: 'time_of_day',
    name: 'Time-of-day risk',
    score: timeScore,
    detail: lateHour ? `Late-night window (${req.context.hour_of_day}:00)` : `Normal hours (${req.context.hour_of_day}:00)`,
  });

  const speedScore = req.context.typing_speed_ms < 120 ? 7 : 1;
  signals.push({
    key: 'tx_velocity',
    name: 'Entry speed & coercion cadence',
    score: speedScore,
    detail: `${req.context.typing_speed_ms} ms/keystroke`,
  });

  const muleScore = req.payee_upi.includes('99') || req.payee_upi.includes('dept') ? 9 : 0;
  signals.push({
    key: 'mule_network_score',
    name: 'Mule graph fan-in',
    score: muleScore,
    detail: muleScore > 0 ? 'Multiple unrelated payers flagged this VPA' : 'Single-merchant profile',
  });

  const risk_score = Math.min(
    100,
    signals.reduce((acc, s) => acc + s.score, 0)
  );
  const decision = risk_score > 70 ? 'block' : risk_score >= 40 ? 'warn' : 'pass';

  const warning_text =
    decision === 'block'
      ? {
          hi: `सावधान! ₹${req.amount.toLocaleString('en-IN')} का यह भुगतान संदिग्ध है। कॉल पर किसी के कहने पर पैसे न भेजें और न ही कलेक्ट रिक्वेस्ट स्वीकार करें।`,
          mr: `सावधान! ₹${req.amount.toLocaleString('en-IN')} चा हा व्यवहार संशयास्पद आहे. कॉलवर कोणाच्याही सांगण्यावरून पैसे पाठवू नका किंवा कलेक्ट विनंती स्वीकारू नका.`,
          en: `High scam risk (${risk_score}/100). Do not pay or approve collect requests while on an unknown call or screen share.`,
        }
      : decision === 'warn'
      ? {
          hi: `चेतावनी: इस भुगतान में जोखिम के संकेत मिले हैं। कृपया 15 सेकंड रुकें और प्राप्तकर्ता की पहचान दोबारा जांचें।`,
          mr: `इशारा: या व्यवहारात जोखमीची चिन्हे आहेत. कृपया 15 सेकंद थांबा आणि प्राप्तकर्त्याची खात्री करा.`,
          en: `Caution (${risk_score}/100): Verify this payee independently before continuing.`,
        }
      : {
          hi: `यह भुगतान सुरक्षित प्रतीत होता है।`,
          mr: `हा व्यवहार सुरक्षित वाटतो.`,
          en: `Low risk (${risk_score}/100). Transaction cleared by ScamShield.`,
        };

  return {
    transaction_id: `TXN-${Date.now().toString().slice(-6)}`,
    risk_score,
    decision,
    warning_text,
    signals,
    cooloff_seconds: decision === 'block' ? 20 : decision === 'warn' ? 10 : 0,
    source: 'simulator',
  };
}

export async function checkPayment(
  req: PaymentCheckRequest,
  useLiveBackend: boolean
): Promise<PaymentCheckResponse> {
  if (useLiveBackend) {
    try {
      const res = await fetch(`${DEFAULT_API_BASE}/check-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });
      if (res.ok) {
        const data = await res.json();
        return { ...data, source: 'fastapi' };
      }
    } catch {
      // Fall back cleanly to local simulator if FastAPI is not running yet
    }
  }
  return evaluateLocalSimulation(req);
}

export async function reportFraud(
  req: FraudComplaintRequest,
  useLiveBackend: boolean
): Promise<FraudComplaintRecord> {
  if (useLiveBackend) {
    try {
      const res = await fetch(`${DEFAULT_API_BASE}/report-fraud`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
      });
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fall back to mock 1930 filing
    }
  }

  const now = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return {
    complaint_id: `CMP-${suffix}`,
    portal_ref_1930: `NCRP-1930-${suffix}`,
    transaction_id: req.transaction_id,
    payee_upi: req.payee_upi,
    amount: req.amount,
    category: req.category,
    status: 'filed_1930',
    filed_at: now,
    steps: [
      { label: 'Complaint & context evidence captured', time: now, done: true },
      { label: 'Fraud agent validated mule VPA graph', time: now, done: true },
      { label: 'Mock 1930 Cybercrime Portal ticket filed', time: now, done: true },
      { label: 'Beneficiary bank lien request queued', time: 'Pending bank ack', done: false },
    ],
  };
}

export async function fetchMetrics(
  useLiveBackend: boolean,
  localLogs: MetricsResponse
): Promise<MetricsResponse> {
  if (useLiveBackend) {
    try {
      const res = await fetch(`${DEFAULT_API_BASE}/metrics`);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fall back to local metrics
    }
  }
  return localLogs;
}
