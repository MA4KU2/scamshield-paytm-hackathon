import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldAlert, Volume2, VolumeX, X } from 'lucide-react';
import type { PaymentCheckResponse, VoiceLang } from '../types/scamshield';

interface ScamShieldModalProps {
  result: PaymentCheckResponse;
  payeeName: string;
  payeeUpi: string;
  amount: number;
  onCancel: () => void;
  onProceedAnyway: () => void;
  onReportFraud: () => void;
}

export function ScamShieldModal({
  result,
  payeeName,
  payeeUpi,
  amount,
  onCancel,
  onProceedAnyway,
  onReportFraud,
}: ScamShieldModalProps) {
  const [lang, setLang] = useState<VoiceLang>('hi');
  const [secondsLeft, setSecondsLeft] = useState<number>(result.cooloff_seconds);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setSecondsLeft(result.cooloff_seconds);
  }, [result]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [secondsLeft]);

  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
      audioRef.current?.pause();
    };
  }, []);

  const handlePlayVoice = () => {
    if (isSpeaking) {
      window.speechSynthesis?.cancel();
      audioRef.current?.pause();
      setIsSpeaking(false);
      return;
    }

    // Prefer backend TTS audio if FastAPI returned audio_url or audio_base64
    if (result.audio_url || result.audio_base64) {
      const src = result.audio_url || `data:audio/mp3;base64,${result.audio_base64}`;
      const audio = new Audio(src);
      audioRef.current = audio;
      audio.onended = () => setIsSpeaking(false);
      audio.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      audio.play().catch(() => setIsSpeaking(false));
      return;
    }

    // Web Speech API fallback for Hindi / Marathi / English
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(result.warning_text[lang]);
      utter.lang = lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN';
      utter.rate = 0.95;
      utter.onend = () => setIsSpeaking(false);
      utter.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utter);
    }
  };

  const isBlock = result.decision === 'block';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="scamshield-modal-title">
      <div className="modal-sheet">
        <div className="modal-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              {isBlock ? (
                <ShieldAlert size={20} color="var(--color-error)" />
              ) : (
                <AlertTriangle size={20} color="var(--color-warn)" />
              )}
              <span className={`score-band score-band--${result.decision}`}>
                {result.decision.toUpperCase()} · {result.risk_score}/100
              </span>
            </div>
            <h2 id="scamshield-modal-title" style={{ fontSize: 'var(--text-xl)' }}>
              {isBlock ? 'Payment paused by ScamShield' : 'Verify before you pay'}
            </h2>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)', marginTop: '4px' }}>
              ₹{amount.toLocaleString('en-IN')} to {payeeName} ({payeeUpi})
            </p>
          </div>
          <button
            type="button"
            className="lang-btn"
            onClick={onCancel}
            aria-label="Close warning modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-warning-box">
          <div className="lang-row">
            <div className="lang-pills" role="group" aria-label="Warning language">
              <button
                type="button"
                className="lang-btn"
                aria-pressed={lang === 'hi'}
                onClick={() => setLang('hi')}
              >
                हिंदी (Hindi)
              </button>
              <button
                type="button"
                className="lang-btn"
                aria-pressed={lang === 'mr'}
                onClick={() => setLang('mr')}
              >
                मराठी (Marathi)
              </button>
              <button
                type="button"
                className="lang-btn"
                aria-pressed={lang === 'en'}
                onClick={() => setLang('en')}
              >
                English
              </button>
            </div>

            <button
              type="button"
              className="lang-btn"
              onClick={handlePlayVoice}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              {isSpeaking ? <VolumeX size={14} /> : <Volume2 size={14} />}
              {isSpeaking ? 'Stop audio' : 'Play voice warning'}
            </button>
          </div>

          <p style={{ fontSize: 'var(--text-md)', lineHeight: 1.5, color: 'var(--color-ink)' }}>
            {result.warning_text[lang]}
          </p>
        </div>

        <div className="cooloff-box">
          <div>
            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 500 }}>Cool-off timer</div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
              {secondsLeft > 0
                ? 'Take a breath. Hang up any unknown call before continuing.'
                : 'Cool-off complete. You can cancel or report this payee.'}
            </div>
          </div>
          <div className="cooloff-timer">{secondsLeft}s</div>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn--ink" onClick={onCancel}>
            Cancel &amp; stay safe
          </button>
          {isBlock ? (
            <button type="button" className="btn btn--danger" onClick={onReportFraud}>
              Report to 1930 portal
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--card"
              disabled={secondsLeft > 0}
              onClick={onProceedAnyway}
            >
              {secondsLeft > 0 ? `Wait ${secondsLeft}s` : 'Proceed anyway'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
