import { useEffect, useState } from 'react';
import { Check, Copy, FileWarning, Send } from 'lucide-react';
import type { ComplaintRecord, ComplaintRequest } from '../types/scamshield';

interface ComplaintTrackerProps {
  complaints: ComplaintRecord[];
  prefill?: {
    transaction_id: string;
    payee_upi: string;
    amount: number;
    category?: string;
  } | null;
  onSubmitComplaint: (payload: ComplaintRequest) => Promise<void>;
}

const SAMPLE_STEPS = [
  { label: 'ScamShield drafts your complaint from the logged transaction', time: 'Step 1', done: false },
  { label: 'Call 1930 (National Cybercrime Helpline) immediately', time: 'Step 2', done: false },
  { label: 'Paste the draft at cybercrime.gov.in and submit it yourself', time: 'Step 3', done: false },
  { label: 'Inform your bank to raise a dispute', time: 'Step 4', done: false },
];

export function ComplaintTracker({
  complaints,
  prefill,
  onSubmitComplaint,
}: ComplaintTrackerProps) {
  const [txnId, setTxnId] = useState(prefill?.transaction_id ?? '');
  const [payeeUpi, setPayeeUpi] = useState(prefill?.payee_upi ?? '');
  const [amount, setAmount] = useState(prefill ? String(prefill.amount) : '');
  const [category, setCategory] = useState(prefill?.category ?? 'Digital arrest');
  const [lostMoney, setLostMoney] = useState(false);
  const [description, setDescription] = useState(
    'ScamShield blocked this suspicious transfer in time. Reporting the caller and suspect VPA so other users stay safe.'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (prefill) {
      setTxnId(prefill.transaction_id);
      setPayeeUpi(prefill.payee_upi);
      setAmount(String(prefill.amount));
      if (prefill.category) setCategory(prefill.category);
    }
  }, [prefill]);

  const handleLostMoneyChange = (lost: boolean) => {
    setLostMoney(lost);
    setDescription(
      lost
        ? 'Money was debited from my account under call pressure. Please help freeze the receiving account and recover the amount.'
        : 'ScamShield blocked this suspicious transfer in time. Reporting the caller and suspect VPA so other users stay safe.'
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const numAmount = Number(amount);
    if (!txnId.trim() || !payeeUpi.trim() || !description.trim()) {
      setErrorMsg('Please fill in all required fields.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+$/.test(payeeUpi.trim())) {
      setErrorMsg('Enter a valid UPI ID (e.g. name@bank).');
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg('Amount must be greater than ₹0.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitComplaint({
        transaction_id: txnId.trim(),
        payee_upi: payeeUpi.trim(),
        amount: numAmount,
        category,
        lost_money: lostMoney,
        description: description.trim(),
        evidence_summary: 'Logged ScamShield check: risk score, reasons, payee and time',
      });
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyDraft = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="workbench-grid">
      <section className="stock">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <FileWarning size={18} color="var(--color-paytm-navy)" />
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            Report fraud to 1930
          </h2>
        </div>
        <p className="section-sub">
          The AI drafts your complaint from the logged transaction. ScamShield never files it for you: you submit it at cybercrime.gov.in or on 1930.
        </p>

        <form className="form-grid" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <span className="field__label">Did you lose money?</span>
            <div className="groove-tabs" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className="groove-tabs__btn"
                aria-pressed={!lostMoney}
                onClick={() => handleLostMoneyChange(false)}
              >
                No (blocked in time)
              </button>
              <button
                type="button"
                className="groove-tabs__btn"
                aria-pressed={lostMoney}
                onClick={() => handleLostMoneyChange(true)}
              >
                Yes (money debited)
              </button>
            </div>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field__label">Transaction ID</span>
              <input
                className="field__input field__input--mono"
                value={txnId}
                onChange={(e) => setTxnId(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span className="field__label">Amount (₹)</span>
              <input
                className="field__input field__input--mono"
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field__label">Suspect UPI ID</span>
              <input
                className="field__input field__input--mono"
                value={payeeUpi}
                onChange={(e) => setPayeeUpi(e.target.value)}
                required
              />
            </label>
            <label className="field">
              <span className="field__label">Scam category</span>
              <select
                className="field__select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option>Digital arrest</option>
                <option>Collect request scam</option>
                <option>KYC scam</option>
                <option>Fake customer care</option>
                <option>Impersonation</option>
                <option>Suspicious pattern</option>
              </select>
            </label>
          </div>

          <label className="field">
            <span className="field__label">Incident summary</span>
            <textarea
              className="field__textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </label>

          {errorMsg && (
            <div style={{ color: 'var(--color-error)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
              {errorMsg}
            </div>
          )}

          <button type="submit" className="btn btn--navy btn--full" disabled={submitting}>
            <Send size={16} />
            {submitting ? 'Drafting complaint...' : 'Draft complaint with evidence'}
          </button>
        </form>
      </section>

      <section className="stock">
        <h2 className="section-title">Your complaint drafts</h2>
        <p className="section-sub">
          Drafts only. Nothing is sent to 1930, the portal or any bank.
        </p>

        {complaints.length === 0 ? (
          <div
            style={{
              padding: 'var(--space-md)',
              borderRadius: 'var(--radius-input)',
              backgroundColor: 'var(--color-paper)',
              border: 'var(--rule-hair) dashed var(--color-rule-2)',
            }}
          >
            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-paytm-navy)', marginBottom: '10px' }}>
              How reporting works (draft a complaint on the left to start)
            </div>
            <div className="timeline-list">
              {SAMPLE_STEPS.map((step) => (
                <div key={step.label} className="timeline-item">
                  <span className="timeline-badge">{step.time}</span>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
                    {step.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 'var(--space-md)' }}>
            {complaints.map((c) => (
              <div
                key={c.complaint_id}
                style={{
                  padding: 'var(--space-md)',
                  borderRadius: 'var(--radius-input)',
                  backgroundColor: 'var(--color-paper)',
                  border: 'var(--rule-hair) solid var(--color-rule-2)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    marginBottom: 'var(--space-sm)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', color: 'var(--color-paytm-navy)' }}>
                      Draft {c.complaint_id}
                    </div>
                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
                      {c.payee_upi} · ₹{c.amount.toLocaleString('en-IN')} · {c.category}
                    </div>
                  </div>
                  <span className="timeline-badge timeline-badge--done">
                    {c.lost_money ? 'Money lost' : 'Stopped in time'}
                  </span>
                </div>

                <div className="timeline-list" style={{ marginBottom: 'var(--space-sm)' }}>
                  {c.steps.map((step) => (
                    <div key={step.label} className="timeline-item">
                      <span
                        className={`timeline-badge ${step.done ? 'timeline-badge--done' : ''}`}
                      >
                        {step.done ? 'Done' : 'To do'}
                      </span>
                      <div>
                        <div style={{ fontSize: 'var(--text-xs)', fontWeight: 500 }}>
                          {step.label}
                        </div>
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
                          {step.time}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-input)',
                    backgroundColor: 'var(--color-cotton)',
                    border: 'var(--rule-hair) solid var(--color-rule)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-paytm-navy)' }}>
                      AI-drafted complaint (copy and submit it yourself)
                    </span>
                    <button
                      type="button"
                      className="lang-btn"
                      onClick={() => handleCopyDraft(c.complaint_id, c.ai_draft)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      {copiedId === c.complaint_id ? <Check size={12} /> : <Copy size={12} />}
                      {copiedId === c.complaint_id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      whiteSpace: 'pre-wrap',
                      fontFamily: 'var(--font-body)',
                      fontSize: 'var(--text-xs)',
                      color: 'var(--color-ink-2)',
                      lineHeight: 1.45,
                    }}
                  >
                    {c.ai_draft}
                  </pre>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
