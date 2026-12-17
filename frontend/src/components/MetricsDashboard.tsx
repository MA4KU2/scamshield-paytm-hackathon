import { useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import type { DecisionLogItem, MetricsResponse } from '../types/scamshield';

interface MetricsDashboardProps {
  metrics: MetricsResponse;
  onRefresh: () => Promise<void>;
  onReset: () => void;
  onReportRow: (row: DecisionLogItem) => void;
}

export function MetricsDashboard({
  metrics,
  onRefresh,
  onReset,
  onReportRow,
}: MetricsDashboardProps) {
  const [loading, setLoading] = useState(false);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      await onRefresh();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--space-md)',
          marginBottom: 'var(--space-md)',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2 className="section-title" style={{ marginBottom: '2px' }}>
            ScamShield telemetry &amp; metrics
          </h2>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-muted)' }}>
            {metrics.dataset_label}
          </p>
        </div>
        <div style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn--card" onClick={handleRefresh} disabled={loading}>
            <RefreshCw size={15} />
            {loading ? 'Refreshing...' : 'Refresh metrics'}
          </button>
          <button type="button" className="btn btn--card" onClick={onReset}>
            <RotateCcw size={15} />
            Reset demo
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-card__label">Scam catch rate</div>
          <div className="kpi-card__value">{metrics.scam_catch_rate_pct.toFixed(1)}%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">False-positive rate</div>
          <div className="kpi-card__value">{metrics.false_positive_rate_pct.toFixed(1)}%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">With-shield vs without</div>
          <div className="kpi-card__value" style={{ fontSize: 'var(--text-lg)' }}>
            {metrics.with_shield_per_1k} vs {metrics.without_shield_per_1k} / 1k
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Amount protected ({metrics.scams_caught} caught)</div>
          <div className="kpi-card__value">
            ₹{metrics.amount_protected_inr.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      <section className="stock">
        <h3 className="section-title">Recent decision log</h3>
        <p className="section-sub">
          Boundary rule: &gt;70 block | 40–70 warn | &lt;40 pass. Auto-updates when you run scenarios.
        </p>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Txn ID</th>
                <th>Time</th>
                <th>Mode</th>
                <th>Payee UPI</th>
                <th>Amount</th>
                <th>Score</th>
                <th>Decision</th>
                <th>Why flagged</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {metrics.recent_decisions.map((row) => (
                <tr key={row.transaction_id}>
                  <td className="num" style={{ fontFamily: 'var(--font-outlier)' }}>
                    {row.transaction_id}
                  </td>
                  <td style={{ color: 'var(--color-muted)' }}>{row.timestamp}</td>
                  <td>{row.mode}</td>
                  <td style={{ fontFamily: 'var(--font-outlier)', fontSize: 'var(--text-xs)' }}>
                    {row.payee_upi}
                  </td>
                  <td className="num" style={{ fontFamily: 'var(--font-outlier)' }}>
                    ₹{row.amount.toLocaleString('en-IN')}
                  </td>
                  <td className="num" style={{ fontFamily: 'var(--font-outlier)' }}>
                    {row.risk_score}
                  </td>
                  <td>
                    <span className={`score-band score-band--${row.decision}`}>
                      {row.decision.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ fontSize: 'var(--text-xs)', color: 'var(--color-ink-2)', minWidth: '180px' }}>
                    {row.why_flagged}
                  </td>
                  <td>
                    {row.decision === 'block' ? (
                      <button
                        type="button"
                        className="lang-btn"
                        onClick={() => onReportRow(row)}
                      >
                        Report
                      </button>
                    ) : (
                      <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-muted)' }}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
