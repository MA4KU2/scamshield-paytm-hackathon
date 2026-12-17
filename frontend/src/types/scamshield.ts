export type PaymentMode = 'send' | 'collect';

export type CallState = 'idle' | 'unknown_call' | 'screen_share';

export type DecisionBand = 'pass' | 'warn' | 'block';

export type VoiceLang = 'en' | 'hi' | 'mr';

export interface PaymentContext {
  call_state: CallState;
  timestamp: string;
  hour_of_day: number;
  typing_speed_ms: number;
}

export interface PaymentCheckRequest {
  mode: PaymentMode;
  payee_upi: string;
  payee_name: string;
  amount: number;
  note: string;
  context: PaymentContext;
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
  scam_type: string;
  confidence: number;
  top_reasons: string[];
  warning_text: Record<VoiceLang, string>;
  signals: SignalDetail[];
  audio_url?: string;
  audio_base64?: string;
  cooloff_seconds: number;
  source: 'fastapi' | 'mock';
}

export interface DemoScenario {
  id: string;
  label: string;
  tag: string;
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
  portal_ref_1930: string;
  transaction_id: string;
  payee_upi: string;
  amount: number;
  category: string;
  lost_money: boolean;
  status: string;
  filed_at: string;
  ai_draft: string;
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

export interface MetricsResponse {
  dataset_label: string;
  false_positive_rate_pct: number;
  scam_catch_rate_pct: number;
  with_shield_per_1k: number;
  without_shield_per_1k: number;
  scams_caught: number;
  amount_protected_inr: number;
  recent_decisions: DecisionLogItem[];
}
