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

export function checkPayment(payload: PaymentCheckRequest, lang?: VoiceLang): Promise<PaymentCheckResponse>;
export function recordPaymentAction(txnId: string, action: 'cancelled' | 'proceeded'): Promise<void>;
export function getMetrics(localFallback?: MetricsResponse): Promise<MetricsResponse>;
export function submitComplaint(payload: ComplaintRequest): Promise<ComplaintRecord>;
