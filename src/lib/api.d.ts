import type {
  ComplaintRecord,
  ComplaintRequest,
  DemoScenario,
  MetricsResponse,
  PaymentCheckRequest,
  PaymentCheckResponse,
  VoiceLang,
} from '../types/scamshield';

export const DEMO_USER_ID: string;
export const DEMO_SCENARIOS: DemoScenario[];
export const INITIAL_METRICS: MetricsResponse;

export function loadDemoScenarios(): Promise<DemoScenario[]>;
export function checkPayment(payload: PaymentCheckRequest, lang?: VoiceLang): Promise<PaymentCheckResponse>;
export function ensureLanguage(result: PaymentCheckResponse, lang: VoiceLang): Promise<PaymentCheckResponse>;
export function recordAction(txnId: string, action: 'cancelled' | 'proceeded'): Promise<void>;
export function sendFeedback(txnId: string, outcome: 'scam' | 'legit'): Promise<void>;
export function getMetrics(local?: MetricsResponse): Promise<MetricsResponse>;
export function submitComplaint(payload: ComplaintRequest, lang?: VoiceLang): Promise<ComplaintRecord>;
