import { RefreshCw } from 'lucide-react';
import type { MetricsResponse } from '../types/scamshield';

interface MetricsDashboardProps {
  metrics: MetricsResponse;
  onRefresh: () => void;
}

export function MetricsDashboard({ metrics, onRefresh }: MetricsDashboardProps) {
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
            Logged decisions from <code style={{ fontFamily: 'var(--font-outlier)' }}>GET /metrics</code>
          </p>
        </div>
        <button type="button" className="btn btn--card" onClick={onRefresh}>
          <RefreshCw size={15} />
          Refresh metrics
        </button>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-card__label">Flag rate</div>
          <div className="kpi-card__value">{metrics.flag_rate_pct.toFixed(1)}%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Fraud per 10k txns</div>
          <div className="kpi-card__value">{metrics.fraud_per_10k.toFixed(1)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Amount protected</div>
          <div className="kpi-card__value">
            ₹{metrics.amount_protected_inr.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-card__label">Avg risk score</div>
          <div className="kpi-card__value">{metrics.avg_risk_score.toFixed(0)}/100</div>
        </div>
      </div>

      <section className="stock">
        <h3 className="section-title">Recent decision log</h3>
        <p className="section-sub">
          Bands: &gt;70 block, 40–70 warn, &lt;40 pass.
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
