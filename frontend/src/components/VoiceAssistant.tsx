import { useEffect, useRef, useState } from 'react';
import { Headphones, Mic, MicOff, PhoneOff } from 'lucide-react';
import { startVoiceAgentSession } from '../lib/api.js';
import type { VoiceLang } from '../types/scamshield';

/**
 * "Talk to ScamShield": a live ElevenLabs voice agent that already knows why the
 * payment was paused. The SDK is loaded on demand so it does not slow the app down.
 */

type Phase = 'idle' | 'connecting' | 'live' | 'ended' | 'error';
type Line = { id: number; who: 'agent' | 'user'; text: string };

// Minimal shape of the SDK conversation object we use.
interface LiveConversation {
  endSession: () => Promise<void>;
  setMicMuted?: (muted: boolean) => void;
}

const LIVEKIT_BY_LOCATION: Record<string, { origin: string; livekitUrl: string }> = {
  'eu-residency': {
    origin: 'wss://api.eu.residency.elevenlabs.io',
    livekitUrl: 'wss://livekit.rtc.eu.residency.elevenlabs.io',
  },
  'in-residency': {
    origin: 'wss://api.in.residency.elevenlabs.io',
    livekitUrl: 'wss://livekit.rtc.in.residency.elevenlabs.io',
  },
};

const STRINGS: Record<
  VoiceLang,
  {
    title: string;
    sub: string;
    start: string;
    connecting: string;
    listening: string;
    speaking: string;
    end: string;
    mute: string;
    unmute: string;
    ended: string;
    privacy: string;
    you: string;
    agent: string;
    errMic: string;
    errConsent: string;
    errConfig: string;
    errGeneric: string;
  }
> = {
  en: {
    title: 'Not sure? Talk to ScamShield',
    sub: 'A voice assistant that knows why this payment was paused. Ask it anything.',
    start: 'Talk to ScamShield',
    connecting: 'Connecting…',
    listening: 'Listening… speak now',
    speaking: 'ScamShield is speaking',
    end: 'End call',
    mute: 'Mute mic',
    unmute: 'Unmute mic',
    ended: 'Call ended. Your payment is still on hold.',
    privacy: 'Your voice is processed by ElevenLabs and not recorded. Never say your PIN or OTP.',
    you: 'You',
    agent: 'ScamShield',
    errMic: 'Microphone access is needed to talk. Allow it in your browser and try again.',
    errConsent: 'You chose not to allow AI processing, so the voice assistant is off.',
    errConfig: 'Voice assistant is not set up on this server yet.',
    errGeneric: 'Could not connect the voice assistant. Please try again.',
  },
  hi: {
    title: 'पक्का नहीं? स्कैमशील्ड से बात करें',
    sub: 'एक वॉइस सहायक जो जानता है कि यह भुगतान क्यों रोका गया। कुछ भी पूछें।',
    start: 'स्कैमशील्ड से बात करें',
    connecting: 'जुड़ रहा है…',
    listening: 'सुन रहा है… अब बोलिए',
    speaking: 'स्कैमशील्ड बोल रहा है',
    end: 'कॉल खत्म करें',
    mute: 'माइक बंद',
    unmute: 'माइक चालू',
    ended: 'कॉल खत्म। आपका भुगतान अभी भी रुका हुआ है।',
    privacy: 'आपकी आवाज़ ElevenLabs प्रोसेस करता है, रिकॉर्ड नहीं होती। अपना PIN या OTP कभी न बोलें।',
    you: 'आप',
    agent: 'स्कैमशील्ड',
    errMic: 'बात करने के लिए माइक की अनुमति चाहिए। ब्राउज़र में अनुमति दें और फिर कोशिश करें।',
    errConsent: 'आपने AI प्रोसेसिंग की अनुमति नहीं दी, इसलिए वॉइस सहायक बंद है।',
    errConfig: 'इस सर्वर पर वॉइस सहायक अभी सेट नहीं है।',
    errGeneric: 'वॉइस सहायक से नहीं जुड़ पाए। फिर कोशिश करें।',
  },
  mr: {
    title: 'खात्री नाही? स्कॅमशील्डशी बोला',
    sub: 'हे पेमेंट का थांबवले हे माहीत असलेला व्हॉइस सहाय्यक. काहीही विचारा.',
    start: 'स्कॅमशील्डशी बोला',
    connecting: 'जोडत आहे…',
    listening: 'ऐकत आहे… आता बोला',
    speaking: 'स्कॅमशील्ड बोलत आहे',
    end: 'कॉल संपवा',
    mute: 'माइक बंद',
    unmute: 'माइक सुरू',
    ended: 'कॉल संपला. तुमचे पेमेंट अजूनही थांबवलेले आहे.',
    privacy: 'तुमचा आवाज ElevenLabs प्रोसेस करते, रेकॉर्ड होत नाही. तुमचा PIN किंवा OTP कधीही सांगू नका.',
    you: 'तुम्ही',
    agent: 'स्कॅमशील्ड',
    errMic: 'बोलण्यासाठी माइकची परवानगी हवी. ब्राउझरमध्ये परवानगी द्या आणि पुन्हा प्रयत्न करा.',
    errConsent: 'तुम्ही AI प्रोसेसिंगला परवानगी दिली नाही, म्हणून व्हॉइस सहाय्यक बंद आहे.',
    errConfig: 'या सर्व्हरवर व्हॉइस सहाय्यक अजून सेट केलेला नाही.',
    errGeneric: 'व्हॉइस सहाय्यकाशी जोडता आले नाही. पुन्हा प्रयत्न करा.',
  },
};

interface VoiceAssistantProps {
  txnId: string;
  lang: VoiceLang;
  /** Called when the live call starts, so the page can stop its own warning audio. */
  onCallStart?: () => void;
}

export function VoiceAssistant({ txnId, lang, onCallStart }: VoiceAssistantProps) {
  const t = STRINGS[lang];
  const [phase, setPhase] = useState<Phase>('idle');
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [error, setError] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const convRef = useRef<LiveConversation | null>(null);
  const lineId = useRef(0);

  // Always hang up when the modal closes.
  useEffect(() => {
    return () => {
      void convRef.current?.endSession().catch(() => {});
      convRef.current = null;
    };
  }, []);

  const start = async () => {
    setError('');
    setLines([]);
    setPhase('connecting');
    try {
      // Ask for the mic first so a refusal gives a clear message.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch {
      setPhase('error');
      setError(t.errMic);
      return;
    }

    try {
      const session = await startVoiceAgentSession(txnId, lang);
      const { Conversation } = await import('@elevenlabs/client');
      const residency = LIVEKIT_BY_LOCATION[session.server_location] ?? {};
      onCallStart?.();
      const conv = await Conversation.startSession({
        conversationToken: session.conversation_token,
        connectionType: 'webrtc',
        ...residency,
        dynamicVariables: session.dynamic_variables,
        overrides: {
          agent: {
            language: session.language,
            firstMessage: session.first_message,
          },
        },
        onConnect: () => setPhase('live'),
        onDisconnect: () => {
          convRef.current = null;
          setAgentSpeaking(false);
          setPhase((p) => (p === 'error' ? p : 'ended'));
        },
        onError: (message: string) => {
          console.warn('[ScamShield voice]', message);
        },
        onModeChange: ({ mode }: { mode: 'speaking' | 'listening' }) => setAgentSpeaking(mode === 'speaking'),
        onMessage: (msg: { message: string; role?: 'user' | 'agent'; source?: 'user' | 'ai' }) => {
          const who: Line['who'] = msg.role === 'user' || msg.source === 'user' ? 'user' : 'agent';
          const text = (msg.message || '').trim();
          if (!text) return;
          lineId.current += 1;
          const id = lineId.current;
          setLines((prev) => [...prev, { id, who, text }].slice(-6));
        },
      });
      convRef.current = conv as unknown as LiveConversation;
      setPhase('live');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      setPhase('error');
      setError(
        code === 'CONSENT_REQUIRED'
          ? t.errConsent
          : code === 'VOICE_AGENT_NOT_CONFIGURED' || code === 'OFFLINE'
          ? t.errConfig
          : t.errGeneric
      );
    }
  };

  const end = async () => {
    const conv = convRef.current;
    convRef.current = null;
    await conv?.endSession().catch(() => {});
    setAgentSpeaking(false);
    setPhase('ended');
  };

  const toggleMic = () => {
    const next = !micMuted;
    convRef.current?.setMicMuted?.(next);
    setMicMuted(next);
  };

  const live = phase === 'live';

  return (
    <section className="voice-assist" aria-label={t.title}>
      <div className="voice-assist__head">
        <Headphones size={18} aria-hidden="true" />
        <div>
          <div className="voice-assist__title">{t.title}</div>
          <div className="voice-assist__sub">{t.sub}</div>
        </div>
      </div>

      {(phase === 'idle' || phase === 'ended' || phase === 'error') && (
        <button type="button" className="btn btn--navy voice-assist__start" onClick={start}>
          <Mic size={16} />
          {t.start}
        </button>
      )}

      {phase === 'connecting' && (
        <div className="voice-assist__status" role="status">
          <span className="voice-assist__dot" />
          {t.connecting}
        </div>
      )}

      {live && (
        <>
          <div className="voice-assist__status" role="status" aria-live="polite">
            <span className={`voice-assist__dot ${agentSpeaking ? 'is-speaking' : 'is-listening'}`} />
            {agentSpeaking ? t.speaking : t.listening}
          </div>
          <div className="voice-assist__controls">
            <button type="button" className="btn btn--card" onClick={toggleMic} aria-pressed={micMuted}>
              {micMuted ? <MicOff size={15} /> : <Mic size={15} />}
              {micMuted ? t.unmute : t.mute}
            </button>
            <button type="button" className="btn btn--danger" onClick={end}>
              <PhoneOff size={15} />
              {t.end}
            </button>
          </div>
        </>
      )}

      {lines.length > 0 && (
        <ol className="voice-assist__transcript" aria-live="polite">
          {lines.map((l) => (
            <li key={l.id} className={`voice-assist__line voice-assist__line--${l.who}`}>
              <strong>{l.who === 'agent' ? t.agent : t.you}:</strong> {l.text}
            </li>
          ))}
        </ol>
      )}

      {phase === 'ended' && <p className="voice-assist__note">{t.ended}</p>}
      {phase === 'error' && error && (
        <p className="voice-assist__error" role="alert">
          {error}
        </p>
      )}
      <p className="voice-assist__privacy">{t.privacy}</p>
    </section>
  );
}
