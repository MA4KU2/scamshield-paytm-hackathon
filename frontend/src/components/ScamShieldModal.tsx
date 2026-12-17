import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, PhoneCall, RotateCcw, ShieldAlert, Volume2, VolumeX, X } from 'lucide-react';
import type { PaymentCheckResponse, VoiceLang } from '../types/scamshield';

interface ScamShieldModalProps {
  result: PaymentCheckResponse;
  payeeName: string;
  payeeUpi: string;
  amount: number;
  lang: VoiceLang;
  onLangChange: (lang: VoiceLang) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  onReplayVoice: (lang: VoiceLang) => void;
  onCancel: () => void;
  onProceedAnyway: () => void;
  onReportFraud: () => void;
}

export function ScamShieldModal({
  result,
  payeeName,
  payeeUpi,
  amount,
  lang,
  onLangChange,
  isMuted,
  onToggleMute,
  onReplayVoice,
  onCancel,
  onProceedAnyway,
  onReportFraud,
}: ScamShieldModalProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(result.cooloff_seconds);
  const [familyNotified, setFamilyNotified] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setSecondsLeft(result.cooloff_seconds);
    setFamilyNotified(false);
    // Only a NEW payment check restarts the timer; switching language must not.
  }, [result.transaction_id, result.cooloff_seconds]);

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

  const handleCallFamily = () => {
    setFamilyNotified(true);
    // Also trigger tel: on mobile devices without navigating away
    const link = document.createElement('a');
    link.href = 'tel:';
    link.click();
  };

  const isBlock = result.decision === 'block';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="scamshield-modal-title">
      <div className="modal-sheet">
        <div className="modal-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
              {isBlock ? (
                <ShieldAlert size={20} color="var(--color-error)" />
              ) : (
                <AlertTriangle size={20} color="var(--color-warn)" />
              )}
              <span className={`score-band score-band--${result.decision}`}>
                {result.decision.toUpperCase()} · {result.risk_score}/100
              </span>
              <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-paytm-navy)' }}>
                {result.scam_type}{result.llm_used ? ' · AI read the text' : ''}
              </span>
            </div>
            <h2 id="scamshield-modal-title" style={{ fontSize: 'var(--text-xl)', color: 'var(--color-paytm-navy)' }}>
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
                aria-pressed={lang === 'en'}
                onClick={() => onLangChange('en')}
              >
                English
              </button>
              <button
                type="button"
                className="lang-btn"
                aria-pressed={lang === 'hi'}
                onClick={() => onLangChange('hi')}
              >
                हिंदी
              </button>
              <button
                type="button"
                className="lang-btn"
                aria-pressed={lang === 'mr'}
                onClick={() => onLangChange('mr')}
              >
                मराठी
              </button>
            </div>

            <div style={{ display: 'inline-flex', gap: '6px' }}>
              <button
                type="button"
                className="lang-btn"
                onClick={() => onReplayVoice(lang)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                <RotateCcw size={13} />
                Replay
              </button>
              <button
                type="button"
                className="lang-btn"
                onClick={onToggleMute}
                aria-pressed={isMuted}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              >
                {isMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                {isMuted ? 'Muted' : 'Mute'}
              </button>
            </div>
          </div>

          {result.warning_title[lang] && (
            <p style={{ fontSize: 'var(--text-lg)', fontWeight: 700, color: 'var(--color-paytm-navy)', marginBottom: '4px' }}>
              {result.warning_title[lang]}
            </p>
          )}
          <p style={{ fontSize: 'var(--text-md)', lineHeight: 1.5, color: 'var(--color-ink)', marginBottom: '10px' }}>
            {result.warning_text[lang] ?? 'Loading warning in this language...'}
          </p>

          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
            <strong style={{ color: 'var(--color-paytm-navy)' }}>Top reasons:</strong>{' '}
            {result.top_reasons.join(' · ')}
          </div>
        </div>

        {result.cooloff_seconds > 0 && (
        <div className="cooloff-box">
          <div>
            <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--color-paytm-navy)' }}>
              {result.cooloff_seconds}-second cool-off timer
            </div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
              {secondsLeft > 0
                ? 'Take a breath. Hang up any unknown call before continuing.'
                : 'Cool-off complete. Cancel or verify independently.'}
            </div>
          </div>
          <div className="cooloff-timer">{secondsLeft}s</div>
        </div>
        )}

        {familyNotified && (
          <div
            style={{
              marginBottom: 'var(--space-sm)',
              padding: '8px 12px',
              borderRadius: 'var(--radius-input)',
              backgroundColor: 'color-mix(in srgb, var(--color-success) 10%, transparent)',
              color: 'var(--color-success)',
              fontSize: 'var(--text-xs)',
              fontWeight: 600,
            }}
          >
            Message sent to family (simulated) — emergency contact notified.
          </div>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className={isBlock ? 'btn btn--navy' : 'btn btn--card'}
            onClick={onCancel}
          >
            Cancel &amp; stay safe
          </button>
          <button type="button" className="btn btn--card" onClick={handleCallFamily}>
            <PhoneCall size={15} />
            Call family
          </button>
          <button
            type="button"
            className="btn btn--card"
            disabled={secondsLeft > 0}
            onClick={onProceedAnyway}
          >
            {secondsLeft > 0 ? `Proceed anyway (${secondsLeft}s)` : 'Proceed anyway'}
          </button>
          <button type="button" className="btn btn--danger" onClick={onReportFraud}>
            Report this fraud
          </button>
        </div>
      </div>
    </div>
  );
}
