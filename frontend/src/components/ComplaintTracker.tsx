import { useState } from 'react';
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
  { label: 'Call 1930 (National Cybercrime Helpline) immediately', time: 'Step 1', done: true },
  { label: 'Submit generated draft at cybercrime.gov.in', time: 'Step 2', done: true },
  { label: 'Inform your bank to raise a UPI dispute & lien', time: 'Step 3', done: true },
];

const CATEGORY_OPTIONS = [
  'collect request scam',
  'fake customer care',
  'kyc scam',
  'digital arrest',
  'impersonation',
  'unknown',
];

export function ComplaintTracker({
  complaints,
  prefill,
  onSubmitComplaint,
}: ComplaintTrackerProps) {
  const [txnId, setTxnId] = useState(prefill?.transaction_id ?? '');
  const [payeeUpi, setPayeeUpi] = useState(prefill?.payee_upi ?? 'cbi.verify.cell@okicici');
  const [amount, setAmount] = useState(String(prefill?.amount ?? 48000));
  const [category, setCategory] = useState(prefill?.category ?? 'digital arrest');
  const [lostMoney, setLostMoney] = useState(false);
  const [description, setDescription] = useState(
    'ScamShield flagged this suspicious transfer in time. Reporting the caller and suspect VPA so other users stay safe.'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleLostMoneyChange = (lost: boolean) => {
    setLostMoney(lost);
    setDescription(
      lost
        ? 'Money was debited from my account under call pressure. Requesting immediate 1930 cybercrime lien and bank freeze.'
        : 'ScamShield flagged this suspicious transfer in time. Reporting the caller and suspect VPA so other users stay safe.'
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const numAmount = Number(amount);
    if (!txnId.trim() || !payeeUpi.trim() || !description.trim()) {
      setErrorMsg('Please run a payment check first or fill in Transaction ID, UPI ID, and incident summary.');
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
        evidence_summary: 'Captured call state, confirmation cadence, and ML/LLM risk profile',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not generate complaint draft. Check that the Transaction ID exists.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyDraft = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const categories = CATEGORY_OPTIONS.includes(category)
    ? CATEGORY_OPTIONS
    : [category, ...CATEGORY_OPTIONS];

  return (
    <div className="workbench-grid">
      <section className="stock">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <FileWarning size={18} color="var(--color-paytm-navy)" />
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            Draft 1930 cybercrime complaint
          </h2>
        </div>
        <p className="section-sub">
          Generates a cybercrime.gov.in draft &amp; evidence pack for you to submit. Nothing is auto-filed to government portals.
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
              <span className="field__label">Transaction ID (from payment check)</span>
              <input
                className="field__input field__input--mono"
                placeholder="t_01..."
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
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            <span className="field__label">Victim statement</span>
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
            {submitting ? 'Generating complaint draft...' : 'Generate 1930 draft & evidence pack'}
          </button>
        </form>
      </section>

      <section className="stock">
        <h2 className="section-title">Complaint drafts &amp; next steps</h2>
        <p className="section-sub">
          Persisted in Rust backend SQLite for your review and submission.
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
              Check a payment first, then generate a draft on the left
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
                      {c.portal_ref_1930}
                    </div>
                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
                      {c.payee_upi} · ₹{c.amount.toLocaleString('en-IN')} · {c.category}
                    </div>
                  </div>
                  <span className="timeline-badge timeline-badge--done">
                    {c.status}
                  </span>
                </div>

                <div className="timeline-list" style={{ marginBottom: 'var(--space-sm)' }}>
                  {c.steps.map((step) => (
                    <div key={step.label} className="timeline-item">
                      <span
                        className={`timeline-badge ${step.done ? 'timeline-badge--done' : ''}`}
                      >
                        {step.done ? 'Next' : 'Queued'}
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
                      1930 / cybercrime.gov.in complaint draft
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
