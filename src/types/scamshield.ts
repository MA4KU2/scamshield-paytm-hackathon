export type PaymentMode = 'send' | 'collect';

export type CallState = 'idle' | 'unknown_call' | 'screen_share';

export type DecisionBand = 'pass' | 'warn' | 'block';

export type VoiceLang = 'hi' | 'mr' | 'en';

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
}

export interface PaymentCheckResponse {
  transaction_id: string;
  risk_score: number;
  decision: DecisionBand;
  warning_text: Record<VoiceLang, string>;
  signals: SignalDetail[];
  audio_url?: string;
  audio_base64?: string;
  cooloff_seconds: number;
  source: 'fastapi' | 'simulator';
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

export interface FraudComplaintRequest {
  transaction_id: string;
  payee_upi: string;
  amount: number;
  category: string;
  description: string;
  evidence_summary: string;
}

export interface FraudComplaintRecord {
  complaint_id: string;
  portal_ref_1930: string;
  transaction_id: string;
  payee_upi: string;
  amount: number;
  category: string;
  status: 'filed_1930' | 'lien_requested' | 'under_review';
  filed_at: string;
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
}

export interface MetricsResponse {
  total_checked: number;
  flagged_count: number;
  blocked_count: number;
  flag_rate_pct: number;
  fraud_per_10k: number;
  amount_protected_inr: number;
  avg_risk_score: number;
  recent_decisions: DecisionLogItem[];
}
