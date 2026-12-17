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
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { ComplaintTracker } from './components/ComplaintTracker';
import { MetricsDashboard } from './components/MetricsDashboard';
import { ScamShieldModal } from './components/ScamShieldModal';
import {
  checkPayment,
  DEMO_SCENARIOS,
  ensureLanguage,
  getMetrics,
  INITIAL_METRICS,
  loadDemoScenarios,
  recordAction,
  sendFeedback,
  submitComplaint,
} from './lib/api.js';
import type {
  CallState,
  ComplaintRecord,
  ComplaintRequest,
  DecisionLogItem,
  DemoScenario,
  MetricsResponse,
  PaymentCheckRequest,
  PaymentCheckResponse,
  PaymentMode,
  VoiceLang,
} from './types/scamshield';

type ActiveTab = 'pay' | 'complaints' | 'metrics';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'UP';
}

function getDemoIcon(id: string) {
  if (id === 'digital_arrest') return <PhoneOff size={18} />;
  if (id === 'collect_kyc') return <QrCode size={18} />;
  if (id === 'fake_customer_care') return <AlertTriangle size={18} />;
  return <Store size={18} />;
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('pay');
  const [lang, setLang] = useState<VoiceLang>('en');
  const [isMuted, setIsMuted] = useState(false);

  // First-launch DPDP consent state
  const [consentDecision, setConsentDecision] = useState<'pending' | 'allowed' | 'declined'>(() => {
    const saved = sessionStorage.getItem('scamshield_dpdp_consent');
    if (saved === 'allowed' || saved === 'declined') return saved;
    return 'pending';
  });

  // Payment UI state
  const [mode, setMode] = useState<PaymentMode>('send');
  const [payeeUpi, setPayeeUpi] = useState('sharmakirana@paytm');
  const [payeeName, setPayeeName] = useState('Sharma Kirana Store');
  const [amount, setAmount] = useState('230');
  const [note, setNote] = useState('');
  const [activeDemoId, setActiveDemoId] = useState<string>('normal_kirana');
  const [demoScenarios, setDemoScenarios] = useState<DemoScenario[]>(DEMO_SCENARIOS as DemoScenario[]);
  // While a demo scenario is loaded and unedited, its exact backend request is sent (deterministic demo).
  const [demoContract, setDemoContract] = useState<Record<string, unknown> | null>(null);
  // "Rushed" signal: time from the payment screen being ready to the user tapping Pay.
  const screenReadyAtRef = useRef<number>(0);

  // Context collector state
  const [callState, setCallState] = useState<CallState>('idle');
  const [hourOfDay, setHourOfDay] = useState<number>(new Date().getHours());
  const [typingSpeedMs, setTypingSpeedMs] = useState<number>(260);
  const lastKeyTimeRef = useRef<number | null>(null);

  // Evaluation & modal state
  const [isChecking, setIsChecking] = useState(false);
  const [lastResult, setLastResult] = useState<PaymentCheckResponse | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [endBanner, setEndBanner] = useState<{
    type: 'pass' | 'cancelled';
    text: string;
  } | null>(null);

  // PWA install prompt (shown only if browser supports native install)
  const [installPrompt, setInstallPrompt] = useState<
    (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null
  >(null);

  // Complaints & Metrics state
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [complaintPrefill, setComplaintPrefill] = useState<{
    transaction_id: string;
    payee_upi: string;
    amount: number;
    category?: string;
  } | null>(null);
  const [metrics, setMetrics] = useState<MetricsResponse>(INITIAL_METRICS as MetricsResponse);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(
        e as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
      );
    };
    const onAppInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  useEffect(() => {
    screenReadyAtRef.current = performance.now();
    loadDemoScenarios().then((items) => setDemoScenarios(items as DemoScenario[]));
    getMetrics(INITIAL_METRICS as MetricsResponse).then((m) => setMetrics(m as MetricsResponse));
  }, []);

  // Live counters change with every check: refresh whenever the Metrics tab is opened.
  useEffect(() => {
    if (activeTab !== 'metrics') return;
    getMetrics(INITIAL_METRICS as MetricsResponse).then((m) =>
      setMetrics((prev) => ({ ...(m as MetricsResponse), scams_caught: prev.scams_caught,
        amount_protected_inr: prev.amount_protected_inr, recent_decisions: prev.recent_decisions }))
    );
  }, [activeTab]);

  // Switching language after a warning: fetch the warning in that language from the backend.
  useEffect(() => {
    if (!lastResult || lastResult.decision === 'pass' || lastResult.warning_text[lang]) return;
    ensureLanguage(lastResult, lang).then((r) => {
      if (r !== lastResult) setLastResult(r as PaymentCheckResponse);
    });
  }, [lang, lastResult]);

  const speakWarning = useCallback(
    (res: PaymentCheckResponse, targetLang: VoiceLang) => {
      if (isMuted) return;
      const audioUrl = res.audio_urls?.[targetLang];
      const text = res.warning_text[targetLang];
      const speakWithBrowser = () => {
        if (!text || !('speechSynthesis' in window)) return;
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = targetLang === 'hi' ? 'hi-IN' : targetLang === 'mr' ? 'mr-IN' : 'en-IN';
        utter.rate = 0.95;
        window.speechSynthesis.speak(utter);
      };
      if (audioUrl) {
        // Server-generated voice (gTTS); fall back to the browser voice if it cannot play.
        new Audio(audioUrl).play().catch(speakWithBrowser);
        return;
      }
      speakWithBrowser();
    },
    [isMuted]
  );

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const handleConsent = (choice: 'allowed' | 'declined') => {
    sessionStorage.setItem('scamshield_dpdp_consent', choice);
    setConsentDecision(choice);
    if (choice === 'declined') {
      setCallState('idle');
    }
  };

  const trackKeystroke = useCallback(() => {
    setDemoContract(null); // the user edited the form: send what they typed, not the demo payload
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
    setDemoContract(scenario.contract ?? null);
    setEndBanner(null);
    setLastResult(null);
    screenReadyAtRef.current = performance.now();
  };

  const logDecision = (res: PaymentCheckResponse, numericAmount: number, decisionOverride?: 'block' | 'warn' | 'pass') => {
    const finalDecision = decisionOverride ?? res.decision;
    const timeStr = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    setMetrics((prev) => {
      const isScam = finalDecision !== 'pass';
      return {
        ...prev,
        scams_caught: prev.scams_caught + (isScam ? 1 : 0),
        amount_protected_inr: prev.amount_protected_inr + (isScam ? numericAmount : 0),
        recent_decisions: [
          {
            transaction_id: res.transaction_id,
            timestamp: timeStr,
            payee_upi: payeeUpi,
            amount: numericAmount,
            risk_score: res.risk_score,
            decision: finalDecision,
            mode,
            why_flagged: res.top_reasons[0] || res.scam_type,
            scam_type: res.scam_type,
          },
          ...prev.recent_decisions.slice(0, 11),
        ],
      };
    });
  };

  const handleCheckPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsChecking(true);
    setEndBanner(null);

    const numericAmount = Number(amount) || 0;
    try {
      const request: PaymentCheckRequest = {
        mode,
        payee_upi: payeeUpi,
        payee_name: payeeName,
        amount: numericAmount,
        note,
        context: {
          call_state: consentDecision === 'declined' ? 'idle' : callState,
          timestamp: new Date().toISOString(),
          hour_of_day: hourOfDay,
          typing_speed_ms: typingSpeedMs,
          time_to_confirm_ms: Math.round(performance.now() - screenReadyAtRef.current),
        },
      };
      if (demoContract) {
        // Unedited demo scenario: send its exact request (respecting the call-state consent choice).
        const ctx = (demoContract.context ?? {}) as Record<string, unknown>;
        request.contract = {
          ...demoContract,
          context: { ...ctx, on_active_call: consentDecision === 'declined' ? false : ctx.on_active_call },
        };
      }
      let res: PaymentCheckResponse;
      try {
        res = (await checkPayment(request, lang)) as PaymentCheckResponse;
      } catch (err) {
        setEndBanner({ type: 'cancelled', text: `Could not check this payment: ${(err as Error).message}` });
        return;
      }
      screenReadyAtRef.current = performance.now();

      setLastResult(res);

      if (res.decision === 'warn' || res.decision === 'block') {
        // Trigger voice warning on the user's tap gesture
        speakWarning(res, lang);
        setShowModal(true);
      } else {
        logDecision(res, numericAmount);
        recordAction(res.transaction_id, 'proceeded');
        setEndBanner({
          type: 'pass',
          text: `Payment verified safe — ₹${numericAmount.toLocaleString('en-IN')} to ${payeeName} cleared (${res.risk_score}/100).`,
        });
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleCancelModal = () => {
    setShowModal(false);
    window.speechSynthesis?.cancel();
    if (lastResult) {
      logDecision(lastResult, Number(amount) || 0);
      recordAction(lastResult.transaction_id, 'cancelled');
      setEndBanner({
        type: 'cancelled',
        text: `Payment cancelled: you stayed safe (risk ${lastResult.risk_score}/100).`,
      });
    }
  };

  const handleProceedAnyway = () => {
    setShowModal(false);
    window.speechSynthesis?.cancel();
    if (lastResult) {
      logDecision(lastResult, Number(amount) || 0);
      recordAction(lastResult.transaction_id, 'proceeded');
    }
    setEndBanner({
      type: 'pass',
      text: `${lastResult && lastResult.cooloff_seconds > 0 ? `Proceeded after the ${lastResult.cooloff_seconds}s cool-off` : 'Proceeded after the warning'} for ₹${(Number(amount) || 0).toLocaleString('en-IN')} to ${payeeName}.`,
    });
  };

  const handleReportFraud = (prefill?: {
    transaction_id: string;
    payee_upi: string;
    amount: number;
    category?: string;
  }) => {
    setShowModal(false);
    window.speechSynthesis?.cancel();
    const reportedTxn = prefill?.transaction_id ?? lastResult?.transaction_id;
    if (reportedTxn) sendFeedback(reportedTxn, 'scam'); // feeds the mule-account detector
    if (prefill) {
      setComplaintPrefill(prefill);
    } else if (lastResult) {
      if (showModal) logDecision(lastResult, Number(amount) || 0); // reported straight from the warning
      setComplaintPrefill({
        transaction_id: lastResult.transaction_id,
        payee_upi: payeeUpi,
        amount: Number(amount) || 0,
        category: lastResult.scam_type,
      });
    }
    setActiveTab('complaints');
  };

  const handleSubmitComplaint = async (payload: ComplaintRequest) => {
    const record = (await submitComplaint(payload, lang)) as ComplaintRecord;
    setComplaints((prev) => [record, ...prev]);
  };

  const handleRefreshMetrics = async () => {
    const updated = (await getMetrics(metrics)) as MetricsResponse;
    setMetrics(updated);
  };

  const handleResetAll = () => {
    sessionStorage.removeItem('scamshield_dpdp_consent');
    setConsentDecision('pending');
    setComplaints([]);
    setEndBanner(null);
    getMetrics(INITIAL_METRICS as MetricsResponse).then((m) => setMetrics(m as MetricsResponse));
    const kirana = demoScenarios.find((d) => d.id === 'normal_kirana');
    if (kirana) applyDemo(kirana);
  };

  return (
    <div className="desk-shell">
      {/* DPDP Act First-Launch Consent Modal */}
      {consentDecision === 'pending' && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="dpdp-title">
          <div className="modal-sheet" style={{ maxWidth: '460px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <Shield size={22} color="var(--color-paytm-navy)" />
              <h2 id="dpdp-title" style={{ fontSize: 'var(--text-xl)', color: 'var(--color-paytm-navy)' }}>
                Allow call-state and device signals?
              </h2>
            </div>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-ink-2)', marginBottom: '12px' }}>
              ScamShield checks active call state, time of day, and entry cadence locally before you pay to stop social-engineering scams.
            </p>
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)', marginBottom: '18px' }}>
              DPDP Act notice: Signals are processed only with your consent for fraud prevention and are never sold or shared with third parties.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn--navy" onClick={() => handleConsent('allowed')}>
                Allow signals
              </button>
              <button type="button" className="btn btn--card" onClick={() => handleConsent('declined')}>
                Not now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paytm.com Crisp White Sticky Topbar */}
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
            <div className="lang-pills" role="group" aria-label="Warning language">
              {(['en', 'hi', 'mr'] as VoiceLang[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  className="lang-btn"
                  aria-pressed={lang === code}
                  onClick={() => setLang(code)}
                >
                  {code === 'en' ? 'EN' : code === 'hi' ? 'हिंदी' : 'मराठी'}
                </button>
              ))}
            </div>
            {installPrompt && (
              <button
                type="button"
                className="mode-toggle__btn mode-toggle__btn--primary"
                onClick={handleInstallApp}
              >
                <Download size={14} />
                Install
              </button>
            )}
            <button
              type="button"
              className="mode-toggle__btn"
              onClick={handleResetAll}
              title="Reset logs, consent, and scenarios for a fresh demo"
            >
              <RotateCcw size={13} />
              Reset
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
                  <span>Real-time UPI Fraud Shield · ML model + AI text reading</span>
                </div>
                <h1>Stop UPI scams before money leaves your account.</h1>
                <p>
                  Detects active scam calls, screen-sharing, and mule VPAs in milliseconds—then pauses risky transfers with a 30s cool-off timer and Hindi or Marathi voice warnings.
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
                    Draft a 1930 complaint
                  </button>
                </div>
              </div>

              <div className="paytm-hero__stats">
                <div className="hero-stat-card">
                  <div className="hero-stat-card__num">ML + AI</div>
                  <div className="hero-stat-card__label">Trained risk model + LLM reads scam messages</div>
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
                  <div className="hero-stat-card__label">AI-drafted complaint, you submit it</div>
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
                {demoScenarios.map((sc) => (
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
                  onClick={() => { setMode('send'); setDemoContract(null); }}
                >
                  Send money
                </button>
                <button
                  type="button"
                  className="groove-tabs__btn"
                  aria-pressed={mode === 'collect'}
                  onClick={() => { setMode('collect'); setDemoContract(null); }}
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
                      onChange={(e) => { setCallState(e.target.value as CallState); setDemoContract(null); }}
                    >
                      <option value="idle">Idle (no active call)</option>
                      <option value="unknown_call">On unknown voice call</option>
                      <option value="screen_share">Screen share active</option>
                    </select>
                  </label>
                </div>

                <div className="form-row-2">
                  <label className="field">
                    <span className="field__label">
                      {mode === 'collect' ? 'Requester UPI ID' : 'Payee UPI ID'}
                    </span>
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
                    <span className="field__label">
                      {mode === 'collect' ? 'Requester name' : 'Payee name'}
                    </span>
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
                    <span className="context-stat__val">
                      {consentDecision === 'declined' ? 'disabled (opt-out)' : callState}
                    </span>
                  </div>
                  <div className="context-stat">
                    <span className="context-stat__label">Local hour</span>
                    <span className="context-stat__val">{hourOfDay}:00</span>
                  </div>
                  <div className="context-stat">
                    <span className="context-stat__label">Keystroke (minor signal)</span>
                    <span className="context-stat__val">{typingSpeedMs > 0 ? `${typingSpeedMs} ms/key` : '—'}</span>
                  </div>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--color-muted)' }}>
                  Simulated signal. Production uses opt-in OS signals.
                </div>

                <button type="submit" className="btn btn--navy btn--full" disabled={isChecking}>
                  <ShieldCheck size={18} />
                  {isChecking
                    ? 'Checking payment...'
                    : mode === 'collect'
                    ? 'Check & approve collect'
                    : 'Check & pay securely'}
                </button>
              </form>

              {endBanner && (
                <div
                  style={{
                    marginTop: 'var(--space-md)',
                    padding: 'var(--space-sm) var(--space-md)',
                    borderRadius: 'var(--radius-input)',
                    border: `1px solid ${
                      endBanner.type === 'pass' ? 'var(--color-success)' : 'var(--color-error)'
                    }`,
                    backgroundColor:
                      endBanner.type === 'pass'
                        ? 'color-mix(in srgb, var(--color-success) 8%, transparent)'
                        : 'color-mix(in srgb, var(--color-error) 8%, transparent)',
                    color: endBanner.type === 'pass' ? 'var(--color-success)' : 'var(--color-error)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    fontSize: 'var(--text-sm)',
                    fontWeight: 600,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {endBanner.type === 'pass' ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                    <span>{endBanner.text}</span>
                  </div>
                  {endBanner.type === 'cancelled' && (
                    <button
                      type="button"
                      className="lang-btn"
                      onClick={() => handleReportFraud()}
                    >
                      Report this fraud
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Right: Deep Navy Risk Score + Scam Type + Warning + 7 Signals */}
            <section className="stock">
              <div className="score-header">
                <div>
                  <div style={{ fontSize: 'var(--text-xs)', opacity: 0.85, marginBottom: '4px' }}>
                    {lastResult
                      ? `${lastResult.scam_type}${lastResult.llm_used ? ' · AI read the text' : ''}`
                      : 'Risk score (0–100)'}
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
                  <div style={{ fontSize: 'var(--text-xs)', opacity: 0.82, marginTop: '6px' }}>
                    &gt;70 block · 40–70 warn · &lt;40 pass
                  </div>
                </div>
              </div>

              {lastResult && (
                <>
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-input)',
                      backgroundColor: 'var(--color-paytm-cyan-soft)',
                      color: 'var(--color-paytm-navy)',
                      fontSize: 'var(--text-xs)',
                      fontWeight: 600,
                      marginBottom: 'var(--space-sm)',
                    }}
                  >
                    {lastResult.warning_text[lang] ?? 'Loading warning in this language...'}
                  </div>

                  <div
                    style={{
                      fontSize: 'var(--text-xs)',
                      color: 'var(--color-ink-2)',
                      marginBottom: 'var(--space-md)',
                    }}
                  >
                    <strong style={{ color: 'var(--color-paytm-navy)' }}>Top reasons:</strong>{' '}
                    {lastResult.top_reasons.join(' · ')}
                  </div>
                </>
              )}

              <div>
                <h3 className="section-title" style={{ fontSize: 'var(--text-md)' }}>
                  Why ScamShield decided this
                </h3>
                <p className="section-sub" style={{ marginBottom: 'var(--space-sm)' }}>
                  Contribution of each signal: ML model (Shapley values) + AI reading of the message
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
                    Tap the button to check this payment.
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
          <MetricsDashboard
            metrics={metrics}
            onRefresh={handleRefreshMetrics}
            onReset={handleResetAll}
            onReportRow={(row: DecisionLogItem) =>
              handleReportFraud({
                transaction_id: row.transaction_id,
                payee_upi: row.payee_upi,
                amount: row.amount,
                category: row.scam_type,
              })
            }
          />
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
          <span>Concept prototype, not affiliated with Paytm.</span>
          <span className="footer-mast__credit">Backend &amp; AI: MA4KU2 · Frontend: VamshiBilla07</span>
          <span className="footer-mast__api">API: /api/v1 (check-payment · complaints · metrics · demo/scenarios)</span>
        </div>
      </footer>

      {showModal && lastResult && (
        <ScamShieldModal
          result={lastResult}
          payeeName={payeeName}
          payeeUpi={payeeUpi}
          amount={Number(amount) || 0}
          lang={lang}
          onLangChange={async (nextLang) => {
            setLang(nextLang);
            const withLang = (await ensureLanguage(lastResult, nextLang)) as PaymentCheckResponse;
            if (withLang !== lastResult) setLastResult(withLang);
            speakWarning(withLang, nextLang);
          }}
          isMuted={isMuted}
          onToggleMute={() => {
            const nextMuted = !isMuted;
            setIsMuted(nextMuted);
            if (nextMuted) window.speechSynthesis?.cancel();
          }}
          onReplayVoice={(targetLang) => speakWarning(lastResult, targetLang)}
          onCancel={handleCancelModal}
          onProceedAnyway={handleProceedAnyway}
          onReportFraud={() => handleReportFraud()}
        />
      )}
    </div>
  );
}

export default App;
