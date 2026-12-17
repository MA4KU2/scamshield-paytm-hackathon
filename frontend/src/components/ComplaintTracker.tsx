import { useState } from 'react';
import { FileWarning, Send } from 'lucide-react';
import type { FraudComplaintRecord } from '../types/scamshield';

interface ComplaintTrackerProps {
  complaints: FraudComplaintRecord[];
  prefill?: {
    transaction_id: string;
    payee_upi: string;
    amount: number;
  } | null;
  onSubmitComplaint: (payload: {
    transaction_id: string;
    payee_upi: string;
    amount: number;
    category: string;
    description: string;
    evidence_summary: string;
  }) => Promise<void>;
}

export function ComplaintTracker({
  complaints,
  prefill,
  onSubmitComplaint,
}: ComplaintTrackerProps) {
  const [txnId, setTxnId] = useState(prefill?.transaction_id ?? 'TXN-904218');
  const [payeeUpi, setPayeeUpi] = useState(prefill?.payee_upi ?? 'cbi.verify.dept@okaxis');
  const [amount, setAmount] = useState(String(prefill?.amount ?? 48500));
  const [category, setCategory] = useState('Digital Arrest / Impersonation');
  const [description, setDescription] = useState(
    'Caller claimed to be from cyber cell and pressured me into an urgent UPI transfer.'
  );
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmitComplaint({
        transaction_id: txnId,
        payee_upi: payeeUpi,
        amount: Number(amount) || 0,
        category,
        description,
        evidence_summary: 'Captured call state, typing cadence, and VPA risk signals',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="workbench-grid">
      <section className="stock">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <FileWarning size={18} />
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            Report fraud to 1930
          </h2>
        </div>
        <p className="section-sub">
          Submits complaint and device context evidence to the Fraud Agent for mock 1930 cybercrime filing.
        </p>

        <form className="form-grid" onSubmit={handleSubmit}>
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
                <option>Digital Arrest / Impersonation</option>
                <option>QR / Collect Request Trap</option>
                <option>KYC / Utility Disconnect</option>
                <option>Fake Job / Investment</option>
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

          <button type="submit" className="btn btn--ink btn--full" disabled={submitting}>
            <Send size={16} />
            {submitting ? 'Filing with Fraud Agent...' : 'File complaint & attach evidence'}
          </button>
        </form>
      </section>

      <section className="stock">
        <h2 className="section-title">After-fraud status tracker</h2>
        <p className="section-sub">
          Live status from the Fraud Agent and mock 1930 Cybercrime Portal.
        </p>

        {complaints.length === 0 ? (
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
            No complaints filed in this session yet. Submit the form or report a blocked transaction.
          </p>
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
                    <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                      {c.portal_ref_1930}
                    </div>
                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>
                      {c.payee_upi} · ₹{c.amount.toLocaleString('en-IN')} · {c.category}
                    </div>
                  </div>
                  <span className="timeline-badge timeline-badge--done">{c.status}</span>
                </div>

                <div className="timeline-list">
                  {c.steps.map((step) => (
                    <div key={step.label} className="timeline-item">
                      <span
                        className={`timeline-badge ${step.done ? 'timeline-badge--done' : ''}`}
                      >
                        {step.done ? 'Done' : 'Queued'}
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
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
