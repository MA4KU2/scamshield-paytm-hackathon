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
  getDemoScenarios,
  getMetrics,
  INITIAL_METRICS,
  listComplaints,
  localizeWarning,
  recordPaymentAction,
  setDpdpConsent,
  submitComplaint,
  submitFeedback,
} from './lib/api.js';
import type {
  CallState,
  ComplaintRecord,
  ComplaintRequest,
  DecisionLogItem,
  DemoScenario,
  MetricsResponse,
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

  const [scenarios, setScenarios] = useState<DemoScenario[]>(DEMO_SCENARIOS as DemoScenario[]);

  // First-launch DPDP consent state
  const [consentDecision, setConsentDecision] = useState<'pending' | 'allowed' | 'declined'>(() => {
    const saved = sessionStorage.getItem('scamshield_dpdp_consent');
    if (saved === 'allowed' || saved === 'declined') return saved;
    return 'pending';
  });

  // Payment UI state (defaults to normal_kirana scenario)
  const [mode, setMode] = useState<PaymentMode>('send');
  const [payeeUpi, setPayeeUpi] = useState('sharmakirana@paytm');
  const [payeeName, setPayeeName] = useState('Sharma Kirana Store');
  const [amount, setAmount] = useState('230');
  const [note, setNote] = useState('');
  const [sharedMessage, setSharedMessage] = useState('');
  const [activeDemoId, setActiveDemoId] = useState<string>('normal_kirana');

  // Context collector state
  const [callState, setCallState] = useState<CallState>('idle');
  const [hourOfDay, setHourOfDay] = useState<number>(() => new Date().getHours());
  const [scenarioLocalTime, setScenarioLocalTime] = useState<string | undefined>(undefined);
  const [scenarioTtcMs, setScenarioTtcMs] = useState<number | undefined>(undefined);
  const [typingSpeedMs, setTypingSpeedMs] = useState<number>(260);
  const lastKeyTimeRef = useRef<number | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  // Evaluation & modal state
  const [isChecking, setIsChecking] = useState(false);
  const [lastResult, setLastResult] = useState<PaymentCheckResponse | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [endBanner, setEndBanner] = useState<{
    type: 'pass' | 'cancelled';
    text: string;
  } | null>(null);

  // PWA install prompt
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

  const stopAllAudio = useCallback(() => {
    window.speechSynthesis?.cancel();
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAllAudio();
    };
  }, [stopAllAudio]);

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
    getDemoScenarios().then((items) => setScenarios(items));
    getMetrics(INITIAL_METRICS as MetricsResponse).then((m) => setMetrics(m));
    listComplaints().then((items) => {
      if (items.length > 0) setComplaints(items);
    });
  }, []);

  const speakWarning = useCallback(
    (res: PaymentCheckResponse, targetLang: VoiceLang) => {
      stopAllAudio();
      if (isMuted) return;
      const audioUrl = res.audio_urls?.[targetLang] ?? res.audio_url;
      if (audioUrl || res.audio_base64) {
        const src = audioUrl || `data:audio/mp3;base64,${res.audio_base64}`;
        const audio = new Audio(src);
        activeAudioRef.current = audio;
        audio.play().catch(() => {
          // Fallback to speechSynthesis if autoplay/audio fails
          if ('speechSynthesis' in window) {
            const text = res.warning_text[targetLang] || res.warning_text.en || '';
            if (text) {
              const utter = new SpeechSynthesisUtterance(text);
              utter.lang = targetLang === 'hi' ? 'hi-IN' : targetLang === 'mr' ? 'mr-IN' : 'en-IN';
              utter.rate = 0.95;
              window.speechSynthesis.speak(utter);
            }
          }
        });
        return;
      }
      if ('speechSynthesis' in window) {
        const text = res.warning_text[targetLang] || res.warning_text.en || '';
        if (!text) return;
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = targetLang === 'hi' ? 'hi-IN' : targetLang === 'mr' ? 'mr-IN' : 'en-IN';
        utter.rate = 0.95;
        window.speechSynthesis.speak(utter);
      }
    },
    [isMuted, stopAllAudio]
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
    void setDpdpConsent(choice === 'allowed');
    if (choice === 'declined') {
      setCallState('idle');
    }
  };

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
    setNote(scenario.note || '');
    setSharedMessage(scenario.shared_message || '');
    setCallState(scenario.call_state);
    setHourOfDay(scenario.hour_of_day);
    setScenarioLocalTime(scenario.local_time);
    setScenarioTtcMs(scenario.time_to_confirm_ms);
    setTypingSpeedMs(scenario.typing_speed_ms);
    if (scenario.language) setLang(scenario.language);
    setEndBanner(null);
    setLastResult(null);
  };

  const handleCheckPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsChecking(true);
    setEndBanner(null);

    const numericAmount = Number(amount) || 0;
    try {
      const res = (await checkPayment(
        {
          mode,
          payee_upi: payeeUpi,
          payee_name: payeeName,
          amount: numericAmount,
          note,
          shared_message: sharedMessage || null,
          context: {
            call_state: consentDecision === 'declined' ? 'idle' : callState,
            timestamp: new Date().toISOString(),
            local_time: scenarioLocalTime,
            hour_of_day: hourOfDay,
            typing_speed_ms: typingSpeedMs,
            time_to_confirm_ms: scenarioTtcMs,
          },
        },
        lang
      )) as PaymentCheckResponse;

      setLastResult(res);
      setComplaintPrefill({
        transaction_id: res.transaction_id,
        payee_upi: payeeUpi,
        amount: numericAmount,
        category: res.scam_type,
      });

      if (res.decision === 'warn' || res.decision === 'block') {
        speakWarning(res, lang);
        setShowModal(true);
      } else {
        await recordPaymentAction(res.transaction_id, 'proceeded');
        setEndBanner({
          type: 'pass',
          text: `Payment verified safe — ₹${numericAmount.toLocaleString('en-IN')} to ${payeeName} cleared (${res.risk_score}/100).`,
        });
      }

      const updatedMetrics = await getMetrics(metrics);
      setMetrics(updatedMetrics);
    } finally {
      setIsChecking(false);
    }
  };

  const handleCancelModal = async () => {
    setShowModal(false);
    stopAllAudio();
    if (lastResult) {
      await recordPaymentAction(lastResult.transaction_id, 'cancelled');
      setEndBanner({
        type: 'cancelled',
        text: `Payment cancelled — stayed safe. Logged as cancelled (${lastResult.risk_score}/100).`,
      });
      const updated = await getMetrics(metrics);
      setMetrics(updated);
    }
  };

  const handleProceedAnyway = async () => {
    setShowModal(false);
    stopAllAudio();
    if (lastResult) {
      await recordPaymentAction(lastResult.transaction_id, 'proceeded');
      const updated = await getMetrics(metrics);
      setMetrics(updated);
    }
    setEndBanner({
      type: 'pass',
      text: `Proceeded after check for ₹${(Number(amount) || 0).toLocaleString('en-IN')} to ${payeeName}.`,
    });
  };

  const handleReportFraud = (prefill?: {
    transaction_id: string;
    payee_upi: string;
    amount: number;
    category?: string;
  }) => {
    setShowModal(false);
    stopAllAudio();
    if (prefill) {
      setComplaintPrefill(prefill);
    } else if (lastResult) {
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
    setComplaints((prev) => [record, ...prev.filter((c) => c.complaint_id !== record.complaint_id)]);
  };

  const handleRefreshMetrics = async () => {
    const updated = (await getMetrics(metrics)) as MetricsResponse;
    setMetrics(updated);
  };

  const handleFeedbackRow = async (row: DecisionLogItem, outcome: 'scam' | 'legit') => {
    const ok = await submitFeedback(row.transaction_id, outcome);
    if (ok) {
      const updated = await getMetrics(metrics);
      setMetrics(updated);
    }
  };

  const handleResetAll = () => {
    stopAllAudio();
    sessionStorage.removeItem('scamshield_dpdp_consent');
    setConsentDecision('pending');
    setEndBanner(null);
    setLastResult(null);
    const kirana = scenarios.find((s) => s.id === 'normal_kirana') || scenarios[3] || scenarios[0];
    if (kirana) applyDemo(kirana);
    void getMetrics(INITIAL_METRICS as MetricsResponse).then(setMetrics);
  };

  const handleModalLangChange = async (nextLang: VoiceLang) => {
    setLang(nextLang);
    if (!lastResult) return;
    const localized = await localizeWarning(lastResult.transaction_id, nextLang, lastResult);
    setLastResult(localized);
    speakWarning(localized, nextLang);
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
                Allow call-state and message signals?
              </h2>
            </div>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-ink-2)', marginBottom: '12px' }}>
              ScamShield checks active call state, time of day, confirmation speed, and any shared SMS/WhatsApp message before you pay to stop social-engineering scams.
            </p>
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)', marginBottom: '18px' }}>
              DPDP Act notice: Shared message text is stored only with your consent for fraud evidence and is never sold or shared with third parties.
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
              onClick={() => {
                setActiveTab('complaints');
                void listComplaints().then((items) => {
                  if (items.length > 0) setComplaints(items);
                });
              }}
            >
              1930 Tracker
            </button>
            <button
              type="button"
              className="nav-groove__btn"
              aria-selected={activeTab === 'metrics'}
              onClick={() => {
                setActiveTab('metrics');
                void handleRefreshMetrics();
              }}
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
              title="Reset consent and form for a fresh demo"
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
                  <span>Real-time UPI Fraud Shield · Rust ML + LLM Engine</span>
                </div>
                <h1>Stop UPI scams before money leaves your account.</h1>
                <p>
                  Detects active scam calls, collect traps, and mule VPAs in milliseconds—then pauses risky transfers with a 30s cool-off timer and Hindi or Marathi voice warnings.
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
                    Draft 1930 report
                  </button>
                </div>
              </div>

              <div className="paytm-hero__stats">
                <div className="hero-stat-card">
                  <div className="hero-stat-card__num">Rust ML</div>
                  <div className="hero-stat-card__label">GBDT + exact Shapley attribution</div>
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
                  <div className="hero-stat-card__label">Cybercrime evidence draft</div>
                </div>
              </div>
            </div>
          </section>

          {/* Vibrant Paytm Sky Cyan Band: Demo Controller */}
          <section className="cyan-band">
            <div className="container">
              <div className="cyan-band__head">
                <h2 className="cyan-band__title">Try Live Scam Scenarios</h2>
                <span className="cyan-band__sub">Select a scenario below, then tap Check &amp; Pay</span>
              </div>
              <div className="demo-grid">
                {scenarios.map((sc) => (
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
                <div className="payee-avatar">{getInitials(payeeName || payeeUpi)}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: 'var(--color-paytm-navy)', fontSize: 'var(--text-sm)' }}>
                    {payeeName || 'Unnamed payee'}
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
                    />
                  </label>
                </div>

                <label className="field">
                  <span className="field__label">Payment note</span>
                  <input
                    className="field__input"
                    placeholder="Optional UPI note"
                    value={note}
                    onChange={(e) => {
                      trackKeystroke();
                      setNote(e.target.value);
                    }}
                  />
                </label>

                <label className="field">
                  <span className="field__label">Shared SMS / WhatsApp message (optional)</span>
                  <textarea
                    className="field__textarea"
                    style={{ minHeight: '64px' }}
                    placeholder="Paste any suspicious message the caller sent you..."
                    value={sharedMessage}
                    onChange={(e) => {
                      trackKeystroke();
                      setSharedMessage(e.target.value);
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
                    <span className="context-stat__label">Keystroke cadence</span>
                    <span className="context-stat__val">{typingSpeedMs} ms/key</span>
                  </div>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--color-muted)' }}>
                  Simulated signal. Production uses opt-in OS signals.
                </div>

                <button type="submit" className="btn btn--navy btn--full" disabled={isChecking}>
                  <ShieldCheck size={18} />
                  {isChecking
                    ? 'Scoring ML + LLM...'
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
                      Draft 1930 report
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Right: Deep Navy Risk Score + Scam Type + Warning + Shapley Signals */}
            <section className="stock">
              <div className="score-header">
                <div>
                  <div style={{ fontSize: 'var(--text-xs)', opacity: 0.85, marginBottom: '4px' }}>
                    {lastResult
                      ? `${lastResult.scam_type}${lastResult.latency_ms !== undefined ? ` · ${lastResult.latency_ms}ms` : ''}`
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

              {lastResult ? (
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
                    {lastResult.warning_text[lang] ||
                      lastResult.warning_text.en ||
                      'Payment verified safe.'}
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
              ) : (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--radius-input)',
                    backgroundColor: 'var(--color-paper)',
                    border: 'var(--rule-hair) dashed var(--color-rule-2)',
                    color: 'var(--color-muted)',
                    fontSize: 'var(--text-xs)',
                    marginBottom: 'var(--space-md)',
                  }}
                >
                  Tap <strong>Check &amp; pay securely</strong> to run the Rust GBDT + Shapley + LLM risk check.
                </div>
              )}

              <div>
                <h3 className="section-title" style={{ fontSize: 'var(--text-md)' }}>
                  Risk attribution signals
                </h3>
                <p className="section-sub" style={{ marginBottom: 'var(--space-sm)' }}>
                  Exact Shapley &amp; guardrail weights ({lastResult?.source === 'mock' ? 'offline fallback' : 'Rust engine'})
                </p>

                {lastResult ? (
                  lastResult.signals.length > 0 ? (
                    <div className="signal-list">
                      {lastResult.signals.map((sig) => {
                        const pct = Math.min(100, Math.round((sig.score / 40) * 100));
                        return (
                          <div key={sig.key} className="signal-row">
                            <div style={{ minWidth: 0 }}>
                              <div className="signal-row__name">{sig.name}</div>
                              <div style={{ color: 'var(--color-muted)' }}>{sig.detail}</div>
                              <div className="signal-meter">
                                <div
                                  className={`signal-meter__fill ${
                                    sig.score >= 20 ? 'signal-meter__fill--high' : ''
                                  }`}
                                  style={{ width: `${Math.max(4, pct)}%` }}
                                />
                              </div>
                            </div>
                            <span className="signal-row__val">{sig.score}%</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-success)', fontWeight: 600 }}>
                      No suspicious risk signals triggered.
                    </p>
                  )
                ) : (
                  <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
                    Signals will appear after running a payment check.
                  </p>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'complaints' && (
          <ComplaintTracker
            key={complaintPrefill?.transaction_id || 'default'}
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
            onFeedbackRow={handleFeedbackRow}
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
          onClick={() => {
            setActiveTab('metrics');
            void handleRefreshMetrics();
          }}
        >
          <BarChart3 size={20} />
          <span>Metrics</span>
        </button>
      </nav>

      <footer className="footer-mast">
        <div className="container footer-mast__inner">
          <span>Concept prototype, not affiliated with Paytm.</span>
          <span>Rust API: POST /api/v1/check-payment · POST /api/v1/complaints · GET /api/v1/metrics</span>
        </div>
      </footer>

      {showModal && lastResult && (
        <ScamShieldModal
          key={lastResult.transaction_id}
          result={lastResult}
          payeeName={payeeName}
          payeeUpi={payeeUpi}
          amount={Number(amount) || 0}
          lang={lang}
          onLangChange={handleModalLangChange}
          isMuted={isMuted}
          onToggleMute={() => {
            const nextMuted = !isMuted;
            setIsMuted(nextMuted);
            if (nextMuted) stopAllAudio();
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
