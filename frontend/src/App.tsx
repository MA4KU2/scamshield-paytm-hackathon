import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Shield, ShieldCheck } from 'lucide-react';
import { ComplaintTracker } from './components/ComplaintTracker';
import { MetricsDashboard } from './components/MetricsDashboard';
import { ScamShieldModal } from './components/ScamShieldModal';
import {
  checkPayment,
  DEMO_SCENARIOS,
  fetchMetrics,
  reportFraud,
} from './lib/scamshieldApi';
import type {
  CallState,
  DemoScenario,
  FraudComplaintRecord,
  MetricsResponse,
  PaymentCheckResponse,
  PaymentMode,
} from './types/scamshield';

type ActiveTab = 'pay' | 'complaints' | 'metrics';

const INITIAL_METRICS: MetricsResponse = {
  total_checked: 42,
  flagged_count: 9,
  blocked_count: 5,
  flag_rate_pct: 21.4,
  fraud_per_10k: 3.2,
  amount_protected_inr: 186500,
  avg_risk_score: 34,
  recent_decisions: [
    {
      transaction_id: 'TXN-884120',
      timestamp: '16:40',
      payee_upi: 'cbi.verify.dept@okaxis',
      amount: 48500,
      risk_score: 91,
      decision: 'block',
      mode: 'send',
    },
    {
      transaction_id: 'TXN-884095',
      timestamp: '16:32',
      payee_upi: 'fastag.kyc.help@paytm',
      amount: 4999,
      risk_score: 58,
      decision: 'warn',
      mode: 'send',
    },
    {
      transaction_id: 'TXN-884041',
      timestamp: '16:18',
      payee_upi: 'sharma.kirana@paytm',
      amount: 185,
      risk_score: 12,
      decision: 'pass',
      mode: 'send',
    },
  ],
};

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('pay');
  const [useLiveBackend, setUseLiveBackend] = useState(false);

  // Payment UI state
  const [mode, setMode] = useState<PaymentMode>('send');
  const [payeeUpi, setPayeeUpi] = useState('sharma.kirana@paytm');
  const [payeeName, setPayeeName] = useState('Sharma General Store');
  const [amount, setAmount] = useState('185');
  const [note, setNote] = useState('Milk and groceries');
  const [activeDemoId, setActiveDemoId] = useState<string>('normal-kirana');

  // Context collector state
  const [callState, setCallState] = useState<CallState>('idle');
  const [hourOfDay, setHourOfDay] = useState<number>(new Date().getHours());
  const [typingSpeedMs, setTypingSpeedMs] = useState<number>(240);
  const lastKeyTimeRef = useRef<number | null>(null);

  // Evaluation & modal state
  const [isChecking, setIsChecking] = useState(false);
  const [lastResult, setLastResult] = useState<PaymentCheckResponse | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [passBanner, setPassBanner] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> });
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  useEffect(() => {
    checkPayment(
      {
        mode: 'send',
        payee_upi: 'sharma.kirana@paytm',
        payee_name: 'Sharma General Store',
        amount: 185,
        note: 'Milk and groceries',
        context: {
          call_state: 'idle',
          timestamp: new Date().toISOString(),
          hour_of_day: new Date().getHours(),
          typing_speed_ms: 240,
        },
      },
      false
    ).then((res) => setLastResult(res));
  }, []);

  const handleInstallApp = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setInstallPrompt(null);
    } else {
      alert('To install ScamShield on your phone:\n• Android Chrome: tap menu (⋮) → "Install app" or "Add to Home screen"\n• iPhone Safari: tap Share (↑) → "Add to Home Screen"');
    }
  };

  // Complaints & Metrics state
  const [complaints, setComplaints] = useState<FraudComplaintRecord[]>([]);
  const [complaintPrefill, setComplaintPrefill] = useState<{
    transaction_id: string;
    payee_upi: string;
    amount: number;
  } | null>(null);
  const [metrics, setMetrics] = useState<MetricsResponse>(INITIAL_METRICS);

  const trackKeystroke = useCallback(() => {
    const now = performance.now();
    if (lastKeyTimeRef.current !== null) {
      const delta = Math.round(now - lastKeyTimeRef.current);
      if (delta > 20 && delta < 1500) {
        setTypingSpeedMs((prev) => Math.round(prev * 0.6 + delta * 0.4));
      }
    }
    lastKeyTimeRef.current = now;
  }, []);

  const applyDemo = (scenario: DemoScenario) => {
    setActiveDemoId(scenario.id);
    setMode(scenario.mode);
    setPayeeUpi(scenario.payee_upi);
    setPayeeName(scenario.payee_name);
    setAmount(String(scenario.amount));
    setNote(scenario.note);
    setCallState(scenario.call_state);
    setHourOfDay(scenario.hour_of_day);
    setTypingSpeedMs(scenario.typing_speed_ms);
    setPassBanner(null);
  };

  const handleCheckPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsChecking(true);
    setPassBanner(null);

    const numericAmount = Number(amount) || 0;
    try {
      const res = await checkPayment(
        {
          mode,
          payee_upi: payeeUpi,
          payee_name: payeeName,
          amount: numericAmount,
          note,
          context: {
            call_state: callState,
            timestamp: new Date().toISOString(),
            hour_of_day: hourOfDay,
            typing_speed_ms: typingSpeedMs,
          },
        },
        useLiveBackend
      );

      setLastResult(res);

      // Log into local metrics view
      const timeStr = new Date().toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setMetrics((prev) => {
        const total = prev.total_checked + 1;
        const flagged = prev.flagged_count + (res.decision !== 'pass' ? 1 : 0);
        const blocked = prev.blocked_count + (res.decision === 'block' ? 1 : 0);
        const saved =
          prev.amount_protected_inr + (res.decision !== 'pass' ? numericAmount : 0);
        return {
          total_checked: total,
          flagged_count: flagged,
          blocked_count: blocked,
          flag_rate_pct: (flagged / total) * 100,
          fraud_per_10k: res.decision === 'block' ? Math.max(1.2, prev.fraud_per_10k - 0.1) : prev.fraud_per_10k,
          amount_protected_inr: saved,
          avg_risk_score:
            (prev.avg_risk_score * prev.total_checked + res.risk_score) / total,
          recent_decisions: [
            {
              transaction_id: res.transaction_id,
              timestamp: timeStr,
              payee_upi: payeeUpi,
              amount: numericAmount,
              risk_score: res.risk_score,
              decision: res.decision,
              mode,
            },
            ...prev.recent_decisions.slice(0, 9),
          ],
        };
      });

      if (res.decision === 'warn' || res.decision === 'block') {
        setShowModal(true);
      } else {
        setPassBanner(
          `Payment of ₹${numericAmount.toLocaleString('en-IN')} to ${payeeName} cleared (${res.risk_score}/100).`
        );
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleReportFromModal = () => {
    setShowModal(false);
    if (lastResult) {
      setComplaintPrefill({
        transaction_id: lastResult.transaction_id,
        payee_upi: payeeUpi,
        amount: Number(amount) || 0,
      });
    }
    setActiveTab('complaints');
  };

  const handleSubmitComplaint = async (payload: {
    transaction_id: string;
    payee_upi: string;
    amount: number;
    category: string;
    description: string;
    evidence_summary: string;
  }) => {
    const record = await reportFraud(payload, useLiveBackend);
    setComplaints((prev) => [record, ...prev]);
  };

  const handleRefreshMetrics = async () => {
    const updated = await fetchMetrics(useLiveBackend, metrics);
    setMetrics(updated);
  };

  return (
    <div className="desk-shell">
      <header className="topbar">
        <div className="container topbar__inner">
          <a href="#top" className="brand" onClick={(e) => { e.preventDefault(); setActiveTab('pay'); }}>
            <Shield className="brand__mark" size={24} strokeWidth={2} color="var(--color-paytm-cyan)" />
            <span className="brand__wordmark">
              <span>
                <span className="brand__pay">pay</span>
                <span className="brand__tm">tm</span>
              </span>
              <span className="brand__shield">ScamShield</span>
            </span>
          </a>

          <nav className="nav-groove" aria-label="Primary workspace">
            <button
              type="button"
              className="nav-groove__btn"
              aria-selected={activeTab === 'pay'}
              onClick={() => setActiveTab('pay')}
            >
              Pay &amp; Protect
            </button>
            <button
              type="button"
              className="nav-groove__btn"
              aria-selected={activeTab === 'complaints'}
              onClick={() => setActiveTab('complaints')}
            >
              Complaint Tracker
            </button>
            <button
              type="button"
              className="nav-groove__btn"
              aria-selected={activeTab === 'metrics'}
              onClick={() => setActiveTab('metrics')}
            >
              Metrics
            </button>
          </nav>

          <div className="mode-toggle">
            {!isInstalled && (
              <button
                type="button"
                className="mode-toggle__btn"
                onClick={handleInstallApp}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Download size={13} />
                Install App
              </button>
            )}
            <button
              type="button"
              className="mode-toggle__btn"
              onClick={() => setUseLiveBackend((v) => !v)}
              title="Switch between local demo simulator and teammates' FastAPI backend at localhost:8000"
            >
              {useLiveBackend ? 'FastAPI (:8000)' : 'Demo Simulator'}
            </button>
          </div>
        </div>
      </header>

      <main className="main-stage container" id="top">
        {activeTab === 'pay' && (
          <>
            <div className="hero-head">
              <h1>Check every UPI payment before money leaves your account.</h1>
              <p>
                Collects call state, time, and typing cadence; scores 7 fraud signals; and pauses risky transfers with Hindi or Marathi voice warnings.
              </p>
            </div>

            <div className="workbench-grid">
              {/* Left: Payment UI + Demo Controller + Context Collector */}
              <section className="stock">
                <div className="demo-strip">
                  <div className="demo-strip__label">
                    Demo controller (3 scams + 1 normal)
                  </div>
                  <div className="demo-grid">
                    {DEMO_SCENARIOS.map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        className="demo-chip"
                        data-active={activeDemoId === sc.id}
                        onClick={() => applyDemo(sc)}
                      >
                        <span className="demo-chip__title">{sc.label}</span>
                        <span className="demo-chip__meta">{sc.tag}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="groove-tabs" role="group" aria-label="Payment flow">
                  <button
                    type="button"
                    className="groove-tabs__btn"
                    aria-pressed={mode === 'send'}
                    onClick={() => setMode('send')}
                  >
                    Send money
                  </button>
                  <button
                    type="button"
                    className="groove-tabs__btn"
                    aria-pressed={mode === 'collect'}
                    onClick={() => setMode('collect')}
                  >
                    Collect request
                  </button>
                </div>

                <form className="form-grid" onSubmit={handleCheckPayment}>
                  <div className="form-row-2">
                    <label className="field">
                      <span className="field__label">Payee UPI ID</span>
                      <input
                        className="field__input field__input--mono"
                        value={payeeUpi}
                        onChange={(e) => {
                          trackKeystroke();
                          setPayeeUpi(e.target.value);
                        }}
                        required
                      />
                    </label>

                    <label className="field">
                      <span className="field__label">Payee name</span>
                      <input
                        className="field__input"
                        value={payeeName}
                        onChange={(e) => {
                          trackKeystroke();
                          setPayeeName(e.target.value);
                        }}
                        required
                      />
                    </label>
                  </div>

                  <div className="form-row-2">
                    <label className="field">
                      <span className="field__label">Amount (₹)</span>
                      <input
                        className="field__input field__input--mono"
                        type="number"
                        min={1}
                        value={amount}
                        onChange={(e) => {
                          trackKeystroke();
                          setAmount(e.target.value);
                        }}
                        required
                      />
                    </label>

                    <label className="field">
                      <span className="field__label">Call state (Context collector)</span>
                      <select
                        className="field__select"
                        value={callState}
                        onChange={(e) => setCallState(e.target.value as CallState)}
                      >
                        <option value="idle">Idle (no active call)</option>
                        <option value="unknown_call">On unknown voice call</option>
                        <option value="screen_share">Screen share active</option>
                      </select>
                    </label>
                  </div>

                  <label className="field">
                    <span className="field__label">Payment note</span>
                    <input
                      className="field__input"
                      value={note}
                      onChange={(e) => {
                        trackKeystroke();
                        setNote(e.target.value);
                      }}
                    />
                  </label>

                  <div className="context-bar" aria-label="Live context collector telemetry">
                    <div className="context-stat">
                      <span className="context-stat__label">Call state</span>
                      <span className="context-stat__val">{callState}</span>
                    </div>
                    <div className="context-stat">
                      <span className="context-stat__label">Local hour</span>
                      <span className="context-stat__val">{hourOfDay}:00</span>
                    </div>
                    <div className="context-stat">
                      <span className="context-stat__label">Entry cadence</span>
                      <span className="context-stat__val">{typingSpeedMs} ms/key</span>
                    </div>
                  </div>

                  <button type="submit" className="btn btn--navy btn--full" disabled={isChecking}>
                    <ShieldCheck size={18} />
                    {isChecking
                      ? 'Scoring 7 signals...'
                      : mode === 'collect'
                      ? 'Check & approve collect'
                      : 'Check & pay'}
                  </button>
                </form>

                {passBanner && (
                  <div
                    style={{
                      marginTop: 'var(--space-md)',
                      padding: 'var(--space-sm) var(--space-md)',
                      borderRadius: 'var(--radius-input)',
                      border: 'var(--rule-hair) solid var(--color-success)',
                      color: 'var(--color-success)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: 'var(--text-sm)',
                    }}
                  >
                    <CheckCircle2 size={16} />
                    <span>{passBanner}</span>
                  </div>
                )}
              </section>

              {/* Right: Live Risk Score & 7 Signals */}
              <section className="stock hairline-panel">
                <div className="score-header">
                  <div>
                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
                      Risk score (0–100)
                    </div>
                    <div className="score-figure">
                      {lastResult ? lastResult.risk_score : '--'}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    {lastResult ? (
                      <span className={`score-band score-band--${lastResult.decision}`}>
                        {lastResult.decision.toUpperCase()}
                      </span>
                    ) : (
                      <span className="score-band">READY</span>
                    )}
                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)', marginTop: '4px' }}>
                      &gt;70 block · 40–70 warn · &lt;40 pass
                    </div>
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 500, color: 'var(--color-muted)', marginBottom: '8px' }}>
                    7 risk signals
                  </div>
                  {lastResult ? (
                    <div className="signal-list">
                      {lastResult.signals.map((sig) => (
                        <div key={sig.key} className="signal-row">
                          <div>
                            <div className="signal-row__name">{sig.name}</div>
                            <div style={{ color: 'var(--color-muted)' }}>{sig.detail}</div>
                          </div>
                          <span className="signal-row__val">+{sig.score}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
                      Pick a demo scenario or enter a payment and click Check &amp; pay to inspect all 7 fraud signals.
                    </p>
                  )}
                </div>
              </section>
            </div>
          </>
        )}

        {activeTab === 'complaints' && (
          <ComplaintTracker
            complaints={complaints}
            prefill={complaintPrefill}
            onSubmitComplaint={handleSubmitComplaint}
          />
        )}

        {activeTab === 'metrics' && (
          <MetricsDashboard metrics={metrics} onRefresh={handleRefreshMetrics} />
        )}
      </main>

      <footer className="footer-mast">
        <div className="container footer-mast__inner">
          <span>ScamShield PWA · React + FastAPI architecture</span>
          <span>Endpoints: POST /check-payment · POST /report-fraud · GET /metrics</span>
        </div>
      </footer>

      {showModal && lastResult && (
        <ScamShieldModal
          result={lastResult}
          payeeName={payeeName}
          payeeUpi={payeeUpi}
          amount={Number(amount) || 0}
          onCancel={() => setShowModal(false)}
          onProceedAnyway={() => {
            setShowModal(false);
            setPassBanner(
              `Proceeded after cool-off for ₹${(Number(amount) || 0).toLocaleString('en-IN')} to ${payeeName}.`
            );
          }}
          onReportFraud={handleReportFromModal}
        />
      )}
    </div>
  );
}

export default App;
