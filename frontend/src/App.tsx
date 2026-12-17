import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileWarning,
  PhoneOff,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Store,
} from 'lucide-react';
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'UP';
}

function getDemoIcon(id: string) {
  if (id === 'scam-digital-arrest') return <PhoneOff size={18} />;
  if (id === 'scam-olx-collect') return <QrCode size={18} />;
  if (id === 'scam-kyc-warn') return <AlertTriangle size={18} />;
  return <Store size={18} />;
}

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
  const [installPrompt, setInstallPrompt] = useState<
    (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null
  >(null);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(
        e as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
      );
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
      alert(
        'To install on your phone:\n• Android Chrome: tap menu (⋮) → "Install app"\n• iPhone Safari: tap Share (↑) → "Add to Home Screen"'
      );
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

    checkPayment(
      {
        mode: scenario.mode,
        payee_upi: scenario.payee_upi,
        payee_name: scenario.payee_name,
        amount: scenario.amount,
        note: scenario.note,
        context: {
          call_state: scenario.call_state,
          timestamp: new Date().toISOString(),
          hour_of_day: scenario.hour_of_day,
          typing_speed_ms: scenario.typing_speed_ms,
        },
      },
      useLiveBackend
    ).then((res) => setLastResult(res));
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
          fraud_per_10k:
            res.decision === 'block'
              ? Math.max(1.2, prev.fraud_per_10k - 0.1)
              : prev.fraud_per_10k,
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
      {/* Paytm.com style crisp white sticky topbar */}
      <header className="topbar">
        <div className="container topbar__inner">
          <a
            href="#top"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('pay');
            }}
            aria-label="Paytm"
          >
            <span className="brand__wordmark">
              <span className="brand__pay">pay</span>
              <span className="brand__tm">tm</span>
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
              1930 Tracker
            </button>
            <button
              type="button"
              className="nav-groove__btn"
              aria-selected={activeTab === 'metrics'}
              onClick={() => setActiveTab('metrics')}
            >
              Live Metrics
            </button>
          </nav>

          <div className="mode-toggle">
            {!isInstalled && (
              <button
                type="button"
                className="mode-toggle__btn mode-toggle__btn--primary"
                onClick={handleInstallApp}
              >
                <Download size={14} />
                Install App
              </button>
            )}
            <button
              type="button"
              className="mode-toggle__btn"
              onClick={() => setUseLiveBackend((v) => !v)}
              title="Switch between Demo Simulator and teammates' FastAPI backend at localhost:8000"
            >
              {useLiveBackend ? 'FastAPI :8000' : 'Demo Mode'}
            </button>
          </div>
        </div>
      </header>

      {activeTab === 'pay' && (
        <>
          {/* Paytm-style Hero Banner */}
          <section className="paytm-hero" id="top">
            <div className="container paytm-hero__grid">
              <div>
                <div className="paytm-hero__tag">
                  <ShieldCheck size={15} color="var(--color-paytm-cyan)" />
                  <span>Real-time UPI Fraud Shield · 7-Signal Risk Engine</span>
                </div>
                <h1>Stop UPI scams before money leaves your account.</h1>
                <p>
                  Detects active scam calls, screen-sharing, and mule VPAs in milliseconds—then pauses risky transfers with a cool-off timer and Hindi or Marathi voice warnings.
                </p>
                <div className="paytm-hero__actions">
                  <a href="#workbench" className="btn btn--navy" style={{ textDecoration: 'none' }}>
                    <ShieldCheck size={17} />
                    Test a payment
                  </a>
                  <button
                    type="button"
                    className="btn btn--card"
                    onClick={() => setActiveTab('complaints')}
                  >
                    <FileWarning size={17} />
                    File 1930 report
                  </button>
                </div>
              </div>

              <div className="paytm-hero__stats">
                <div className="hero-stat-card">
                  <div className="hero-stat-card__num">7 Signals</div>
                  <div className="hero-stat-card__label">Call, speed, time &amp; mule graph</div>
                </div>
                <div className="hero-stat-card">
                  <div className="hero-stat-card__num">&gt;70 Block</div>
                  <div className="hero-stat-card__label">40–70 Warn · &lt;40 Pass</div>
                </div>
                <div className="hero-stat-card">
                  <div className="hero-stat-card__num">HI / MR</div>
                  <div className="hero-stat-card__label">Local-language voice alerts</div>
                </div>
                <div className="hero-stat-card">
                  <div className="hero-stat-card__num">1930</div>
                  <div className="hero-stat-card__label">One-tap cybercrime filing</div>
                </div>
              </div>
            </div>
          </section>

          {/* Vibrant Paytm Sky Cyan Band: Demo Controller */}
          <section className="cyan-band">
            <div className="container">
              <div className="cyan-band__head">
                <h2 className="cyan-band__title">Try Live Scam Scenarios</h2>
                <span className="cyan-band__sub">Demo controller: 3 scams + 1 normal payment</span>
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
                    <div className="demo-chip__icon">{getDemoIcon(sc.id)}</div>
                    <span className="demo-chip__title">{sc.label}</span>
                    <span className="demo-chip__meta">{sc.tag}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      <main className="main-stage container" id="workbench">
        {activeTab === 'pay' && (
          <div className="workbench-grid">
            {/* Left: Paytm UPI Payment Card */}
            <section className="stock">
              <h2 className="section-title">UPI Payment Check</h2>
              <p className="section-sub">
                Send or approve a collect request with live device context.
              </p>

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

              <div className="payee-banner">
                <div className="payee-avatar">{getInitials(payeeName)}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: 'var(--color-paytm-navy)', fontSize: 'var(--text-sm)' }}>
                    {payeeName}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-outlier)',
                      fontSize: 'var(--text-xs)',
                      color: 'var(--color-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {payeeUpi}
                  </div>
                </div>
              </div>

              <form className="form-grid" onSubmit={handleCheckPayment}>
                <div className="form-row-2">
                  <label className="field">
                    <span className="field__label">Amount (₹)</span>
                    <input
                      className="field__input field__input--amount"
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
                    : 'Check & pay securely'}
                </button>
              </form>

              {passBanner && (
                <div
                  style={{
                    marginTop: 'var(--space-md)',
                    padding: 'var(--space-sm) var(--space-md)',
                    borderRadius: 'var(--radius-input)',
                    border: 'var(--rule-hair) solid var(--color-success)',
                    backgroundColor: 'color-mix(in srgb, var(--color-success) 8%, transparent)',
                    color: 'var(--color-success)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: 'var(--text-sm)',
                    fontWeight: 500,
                  }}
                >
                  <CheckCircle2 size={16} />
                  <span>{passBanner}</span>
                </div>
              )}
            </section>

            {/* Right: Deep Navy Risk Score + 7 Signals */}
            <section className="stock">
              <div className="score-header">
                <div>
                  <div style={{ fontSize: 'var(--text-xs)', opacity: 0.8, marginBottom: '4px' }}>
                    Risk score (0–100)
                  </div>
                  <div className="score-figure">
                    {lastResult ? lastResult.risk_score : '--'}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  {lastResult ? (
                    <span className={`score-band score-band--${lastResult.decision}`}>
                      {lastResult.decision === 'block' ? (
                        <ShieldAlert size={14} />
                      ) : (
                        <Activity size={14} />
                      )}
                      {lastResult.decision.toUpperCase()}
                    </span>
                  ) : (
                    <span className="score-band">READY</span>
                  )}
                  <div style={{ fontSize: 'var(--text-xs)', opacity: 0.78, marginTop: '6px' }}>
                    &gt;70 block · 40–70 warn · &lt;40 pass
                  </div>
                </div>
              </div>

              <div>
                <h3 className="section-title" style={{ fontSize: 'var(--text-md)' }}>
                  7 fraud signals
                </h3>
                <p className="section-sub" style={{ marginBottom: 'var(--space-sm)' }}>
                  Live weighted rules &amp; context breakdown
                </p>

                {lastResult ? (
                  <div className="signal-list">
                    {lastResult.signals.map((sig) => {
                      const pct = Math.min(100, Math.round((sig.score / 32) * 100));
                      return (
                        <div key={sig.key} className="signal-row">
                          <div style={{ minWidth: 0 }}>
                            <div className="signal-row__name">{sig.name}</div>
                            <div style={{ color: 'var(--color-muted)' }}>{sig.detail}</div>
                            <div className="signal-meter">
                              <div
                                className={`signal-meter__fill ${
                                  sig.score >= 18 ? 'signal-meter__fill--high' : ''
                                }`}
                                style={{ width: `${Math.max(4, pct)}%` }}
                              />
                            </div>
                          </div>
                          <span className="signal-row__val">+{sig.score}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
                    Loading risk signals...
                  </p>
                )}
              </div>
            </section>
          </div>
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

      {/* Mobile Bottom App Navigation Bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className="mobile-bottom-nav__btn"
          aria-selected={activeTab === 'pay'}
          onClick={() => setActiveTab('pay')}
        >
          <ShieldCheck size={20} />
          <span>Pay &amp; Shield</span>
        </button>
        <button
          type="button"
          className="mobile-bottom-nav__btn"
          aria-selected={activeTab === 'complaints'}
          onClick={() => setActiveTab('complaints')}
        >
          <FileWarning size={20} />
          <span>1930 Tracker</span>
        </button>
        <button
          type="button"
          className="mobile-bottom-nav__btn"
          aria-selected={activeTab === 'metrics'}
          onClick={() => setActiveTab('metrics')}
        >
          <BarChart3 size={20} />
          <span>Metrics</span>
        </button>
      </nav>

      <footer className="footer-mast">
        <div className="container footer-mast__inner">
          <span>Paytm ScamShield PWA · React + FastAPI architecture</span>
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
