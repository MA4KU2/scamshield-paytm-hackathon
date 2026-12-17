export type PaymentMode = 'send' | 'collect';

export type CallState = 'idle' | 'unknown_call' | 'screen_share';

export type DecisionBand = 'pass' | 'warn' | 'block';

export type VoiceLang = 'en' | 'hi' | 'mr';

export interface PaymentContext {
  call_state: CallState;
  timestamp: string;
  hour_of_day: number;
  typing_speed_ms: number;
  /** ms from the payment screen opening to the user tapping Pay (scored as "rushed") */
  time_to_confirm_ms?: number;
}

export interface PaymentCheckRequest {
  mode: PaymentMode;
  payee_upi: string;
  payee_name: string;
  amount: number;
  note: string;
  shared_message?: string;
  context: PaymentContext;
  /** Exact backend request for a demo scenario (keeps demo results deterministic). */
  contract?: Record<string, unknown>;
}

export interface SignalDetail {
  name: string;
  key: string;
  score: number;
  detail: string;
  minor?: boolean;
}

export interface PaymentCheckResponse {
  transaction_id: string;
  risk_score: number;
  decision: DecisionBand;
  /** Human label, e.g. "KYC scam" */
  scam_type: string;
  /** Contract enum, e.g. "kyc_scam" */
  scam_type_code: string;
  top_reasons: string[];
  /** Warning text per language; filled on demand (see ensureLanguage). */
  warning_text: Partial<Record<VoiceLang, string>>;
  warning_title: Partial<Record<VoiceLang, string>>;
  audio_urls: Partial<Record<VoiceLang, string | undefined>>;
  signals: SignalDetail[];
  cooloff_seconds: number;
  llm_used: boolean;
  latency_ms: number;
  source: 'fastapi' | 'mock';
  _request: Record<string, unknown> | null;
}

export interface DemoScenario {
  id: string;
  label: string;
  description?: string;
  tag: string;
  shared_message?: string;
  time_to_confirm_ms?: number;
  contract?: Record<string, unknown>;
  mode: PaymentMode;
  payee_upi: string;
  payee_name: string;
  amount: number;
  note: string;
  call_state: CallState;
  hour_of_day: number;
  typing_speed_ms: number;
}

export interface ComplaintRequest {
  transaction_id: string;
  payee_upi: string;
  amount: number;
  category: string;
  lost_money: boolean;
  description: string;
  evidence_summary: string;
}

export interface ComplaintRecord {
  complaint_id: string;
  transaction_id: string;
  payee_upi: string;
  amount: number;
  category: string;
  lost_money: boolean;
  status: string;
  filed_at: string;
  ai_draft: string;
  evidence?: Record<string, unknown>;
  steps: { label: string; time: string; done: boolean }[];
}

export interface DecisionLogItem {
  transaction_id: string;
  timestamp: string;
  payee_upi: string;
  amount: number;
  risk_score: number;
  decision: DecisionBand;
  mode: PaymentMode;
  why_flagged: string;
  scam_type: string;
}

export interface LiveMetrics {
  total_checks: number;
  by_decision: { pass: number; warn: number; hard_stop: number };
  cancelled_after_warning: number;
  proceeded_after_warning: number;
  avg_latency_ms: number;
  llm_call_rate: number;
}

export interface MetricsResponse {
  dataset_label: string;
  /** From the backend's held-out test set; null until loaded. */
  false_positive_rate_pct: number | null;
  scam_catch_rate_pct: number | null;
  precision_pct: number | null;
  live: LiveMetrics | null;
  mule_accounts_flagged?: number;
  /** This browser session only. */
  scams_caught: number;
  amount_protected_inr: number;
  recent_decisions: DecisionLogItem[];
}
