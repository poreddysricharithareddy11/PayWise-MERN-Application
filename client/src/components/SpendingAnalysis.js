import React, { useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import { ArcElement, BarElement, CategoryScale, Chart as ChartJS, LinearScale, Tooltip } from 'chart.js';
import { toast } from 'react-toastify';
import { setCategoryLimit } from '../api';
import { errorMessage, formatMoney, sortCategories, toCsv } from '../utils';
import { buildReport, PERIODS } from '../reports';
import { Avatar, LimitBar } from './ui';
import { CategoryIcon, Icon } from './icons';
import { printWithPermission, saveFile, usePasswordGate } from './PasswordGate';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip);

const COLORS = ['#6d3bd9', '#0ea5e9', '#f59e0b', '#10b981', '#ec4899', '#6366f1', '#ef4444', '#14b8a6', '#f97316', '#84cc16'];
const money = { callbacks: { label: (c) => ` ${c.dataset.label || c.label}: ${formatMoney(c.raw)}` } };

const LimitRow = ({ category, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const { name, spent, limit } = category;

  const save = async (next) => {
    setBusy(true);
    if (await onSave(name, next)) setEditing(false);
    setBusy(false);
  };

  return (
    <li className="limit-row">
      <div className="card-head">
        <strong className="with-icon"><CategoryIcon name={name} size={18} /> {name}</strong>
        <small className="muted">Spent {formatMoney(spent)} this month</small>
      </div>
      {limit > 0 && <LimitBar spent={spent} limit={limit} />}
      {editing ? (
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); save(Number(value)); }}>
          <input type="number" min="0.01" step="0.01" required autoFocus aria-label={`Limit for ${name}`} value={value} onChange={(e) => setValue(e.target.value)} />
          <button type="submit" className="button primary small" disabled={busy}>Save</button>
          <button type="button" className="button ghost small" onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : (
        <div className="card-head">
          <small className={limit > 0 && spent > limit ? 'error-text' : 'muted'}>
            {limit === 0 ? 'No limit set' : spent > limit ? `${formatMoney(spent - limit)} over ${formatMoney(limit)}` : `${formatMoney(limit - spent)} left of ${formatMoney(limit)}`}
          </small>
          <span>
            <button type="button" className="link" onClick={() => { setValue(limit > 0 ? String(limit) : ''); setEditing(true); }}>
              {limit > 0 ? 'Edit limit' : 'Set limit'}
            </button>
            {limit > 0 && <button type="button" className="link danger" disabled={busy} onClick={() => save(0)}>Remove</button>}
          </span>
        </div>
      )}
    </li>
  );
};

const Kpi = ({ label, value, note, tone = '' }) => (
  <div className="card kpi">
    <small>{label}</small>
    <strong className={tone}>{value}</strong>
    <small className="muted">{note}</small>
  </div>
);

const SpendingAnalysis = ({ userId, categories, transactions, onChanged, onManageCategories, onViewCategory }) => {
  const [period, setPeriod] = useState('month');
  const report = buildReport(transactions, userId, period);
  const periodLabel = PERIODS.find((p) => p.id === period).label;

  const saveLimit = async (name, limit) => {
    try {
      await setCategoryLimit(userId, name, limit);
      toast.success(limit > 0 ? `${name} limit set to ${formatMoney(limit)}` : `${name} limit removed`);
      await onChanged();
      return true;
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save the limit.'));
      return false;
    }
  };

  const [askPassword, passwordPrompt] = usePasswordGate(userId);
  const download = () => askPassword('Download CSV', () => saveFile(toCsv(report.items, userId), `paywise-report-${period}.csv`));
  const printReport = () => askPassword('Print or save as PDF', printWithPermission);

  const axis = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim() || '#666';

  return (
    <div className="report">
      <div className="report-toolbar no-print">
        <div className="chips" role="group" aria-label="Report period">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" className={period === p.id ? 'chip selected' : 'chip'} aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</button>
          ))}
        </div>
        <div className="chips">
          <button type="button" className="chip" onClick={download} disabled={report.items.length === 0}><Icon name="download" size={15} /> CSV</button>
          <button type="button" className="chip" onClick={printReport}><Icon name="print" size={15} /> Print / PDF</button>
        </div>
      </div>
      {passwordPrompt}
      <p className="print-only">PayWise report · {periodLabel} · generated {new Date().toLocaleString('en-IN')}</p>

      <div className="kpis">
        <Kpi
          label="Total spent"
          value={formatMoney(report.spent)}
          note={report.change === null ? `${report.payments} payment${report.payments === 1 ? '' : 's'}` : `${report.change > 0 ? '▲' : report.change < 0 ? '▼' : ''} ${Math.abs(report.change)}% vs previous period`}
        />
        <Kpi label="Total received" value={formatMoney(report.received)} tone="in" note={periodLabel} />
        <Kpi label="Net flow" value={`${report.net > 0 ? '+' : ''}${formatMoney(report.net)}`} tone={report.net < 0 ? 'out' : 'in'} note="Received minus spent" />
        <Kpi label="Average payment" value={formatMoney(report.average)} note={report.largest ? `Largest ${formatMoney(report.largest.amount)}` : 'No payments yet'} />
      </div>

      {report.items.length === 0 ? (
        <section className="card"><p className="empty">No transactions in this period. Choose another period or make a payment.</p></section>
      ) : (
        <>
          {report.highlights.length > 0 && (
            <ul className="highlights" aria-label="Highlights">
              {report.highlights.map((h) => (
                <li key={h.label} className="card highlight">
                  <span className="action-icon soft"><Icon name={h.icon} size={20} /></span>
                  <span className="row-main">
                    <small>{h.label}</small>
                    <strong>{h.value || formatMoney(h.amount)}</strong>
                    <small>{h.note || (h.value ? formatMoney(h.amount) : 'This month so far')}</small>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <section className="card">
            <div className="card-head">
              <h2>Cash flow</h2>
              <span className="key"><i className="dot" style={{ background: '#6d3bd9' }} /> Spent <i className="dot" style={{ background: '#10b981' }} /> Received</span>
            </div>
            <div className="trend">
              <Bar
                data={{
                  labels: report.trend.map((b) => b.label),
                  datasets: [
                    { label: 'Spent', data: report.trend.map((b) => b.spent), backgroundColor: '#6d3bd9', borderRadius: 4, maxBarThickness: 28 },
                    { label: 'Received', data: report.trend.map((b) => b.received), backgroundColor: '#10b981', borderRadius: 4, maxBarThickness: 28 },
                  ],
                }}
                options={{
                  maintainAspectRatio: false,
                  interaction: { mode: 'index', intersect: false },
                  plugins: { tooltip: money },
                  scales: { x: { grid: { display: false }, ticks: { color: axis, maxRotation: 0, autoSkipPadding: 12 } }, y: { beginAtZero: true, ticks: { color: axis }, grid: { color: 'rgba(128,128,128,0.15)' } } },
                }}
              />
            </div>
          </section>

          <div className="two">
            <section className="card">
              <h2>Where your money went</h2>
              {report.categories.length === 0 ? (
                <p className="empty">Nothing spent in this period.</p>
              ) : (
                <>
                  <div className="donut">
                    <Doughnut
                      data={{ labels: report.categories.map((c) => c.key), datasets: [{ data: report.categories.map((c) => c.amount), backgroundColor: report.categories.map((_, i) => COLORS[i % COLORS.length]), borderWidth: 0, spacing: report.categories.length > 1 ? 3 : 0 }] }}
                      options={{ cutout: '72%', maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: (c) => ` ${formatMoney(c.raw)}` } } } }}
                    />
                    <div className="donut-total"><small>Spent</small><strong>{formatMoney(report.spent)}</strong></div>
                  </div>
                  <ul>
                    {report.categories.map((c, i) => (
                      <li key={c.key}>
                        <button type="button" className="legend-row" onClick={() => onViewCategory(c.key)} title={`See ${c.key} transactions`}>
                          <i className="dot" style={{ background: COLORS[i % COLORS.length] }} />
                          <span>{c.key} <small className="muted">· {c.count}</small></span>
                          <strong>{formatMoney(c.amount)}</strong>
                          <small className="muted">{Math.round((c.amount / report.spent) * 100)}%</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>

            <section className="card">
              <h2>Top people you paid</h2>
              {report.payees.length === 0 ? (
                <p className="empty">No payments in this period.</p>
              ) : (
                <ul>
                  {report.payees.slice(0, 5).map((p) => (
                    <li key={p.key} className="payee-row">
                      <Avatar name={p.name} />
                      <span className="row-main">
                        <strong>{p.name}</strong>
                        <small>{p.count} payment{p.count === 1 ? '' : 's'}</small>
                        <span className="bar"><span className="bar-fill brand-fill" style={{ width: `${(p.amount / report.payees[0].amount) * 100}%` }} /></span>
                      </span>
                      <strong>{formatMoney(p.amount)}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      <section className="card no-print">
        <div className="card-head">
          <h2>Monthly spending limits</h2>
          <button type="button" className="button ghost small" onClick={onManageCategories}>Manage categories</button>
        </div>
        <p className="muted">Limits count what you spend in the current calendar month and start again on the 1st, whatever period is chosen above.</p>
        <ul>{sortCategories(categories).map((c) => <LimitRow key={c.name} category={c} onSave={saveLimit} />)}</ul>
      </section>
    </div>
  );
};

export default SpendingAnalysis;
