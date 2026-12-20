import type {
  ComplaintRecord,
  ComplaintRequest,
  DemoScenario,
  MetricsResponse,
  PaymentCheckRequest,
  PaymentCheckResponse,
  VoiceLang,
} from '../types/scamshield';

export const DEMO_SCENARIOS: DemoScenario[];
export const INITIAL_METRICS: MetricsResponse;

export function getDemoScenarios(): Promise<DemoScenario[]>;
export function checkPayment(payload: PaymentCheckRequest, lang?: VoiceLang): Promise<PaymentCheckResponse>;
export function localizeWarning(
  txnId: string,
  lang: VoiceLang,
  current: PaymentCheckResponse
): Promise<PaymentCheckResponse>;
export function recordPaymentAction(txnId: string, action: 'cancelled' | 'proceeded'): Promise<void>;
export function submitFeedback(txnId: string, outcome: 'scam' | 'legit'): Promise<boolean>;
export function setDpdpConsent(consent: boolean, userId?: string): Promise<void>;
export function getMetrics(localFallback?: MetricsResponse): Promise<MetricsResponse>;
export function listComplaints(userId?: string): Promise<ComplaintRecord[]>;
export function submitComplaint(payload: ComplaintRequest, lang?: VoiceLang): Promise<ComplaintRecord>;
