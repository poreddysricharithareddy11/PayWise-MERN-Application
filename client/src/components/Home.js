import React, { useState } from 'react';
import { describeTransaction, formatMoney, limitState, sortCategories } from '../utils';
import { buildReport } from '../reports';
import { Avatar, TransactionRow } from './ui';
import { CategoryIcon, Icon } from './icons';

const Action = ({ icon, label, onClick, soft }) => (
  <button type="button" className="action" onClick={onClick}>
    <span className={soft ? 'action-icon soft' : 'action-icon'}><Icon name={icon} /></span>
    <span>{label}</span>
  </button>
);

const Home = ({ user, account, transactions, onPay, onScan, onMyQr, onNavigate, onOpen, onThread, onManageCategories }) => {
  const [showBalance, setShowBalance] = useState(false);
  const month = buildReport(transactions, user.userId, 'month');
  const top = month.categories.slice(0, 3);
  const overLimit = account.categories.filter((c) => limitState(c.spent, c.limit) === 'over');
  const nearLimit = account.categories.filter((c) => limitState(c.spent, c.limit) === 'near');

  // everyone you've paid or been paid by, most recent first
  const people = new Map();
  transactions.forEach((t) => {
    const { name, upiId } = describeTransaction(t, user.userId);
    if (upiId && !people.has(upiId)) people.set(upiId, { name, upiId });
  });
  const contacts = [...people.values()].slice(0, 8);
  const categories = sortCategories(account.categories).filter((c) => c.name !== 'Other');

  return (
    <div className="home">
      <div className="col">
        <section className="card">
          <h2>Transfer money</h2>
          <div className="actions three">
            <Action icon="scan" label="Scan QR" onClick={onScan} />
            <Action icon="phone" label="To mobile number" onClick={() => onPay({ mode: 'phone' })} />
            <Action icon="at" label="To UPI ID" onClick={() => onPay({ mode: 'upi' })} />
            <Action icon="qr" label="My QR code" onClick={onMyQr} />
            <Action icon="wallet" label={showBalance ? 'Hide balance' : 'Check balance'} onClick={() => setShowBalance((v) => !v)} />
            <Action icon="history" label="Transaction history" onClick={() => onNavigate('history')} />
          </div>
          <div className="balance-strip" aria-live="polite">
            <span>PayWise balance</span>
            <strong data-testid="balance">{showBalance ? formatMoney(account.balance) : '₹ ••••••'}</strong>
          </div>
        </section>

        {overLimit.length > 0 && (
          <button type="button" className="alert alert-warning as-button" onClick={() => onNavigate('insights')}>
            You're over this month's limit in {overLimit.map((c) => c.name).join(', ')}. Review →
          </button>
        )}

        {nearLimit.length > 0 && (
          <button type="button" className="alert alert-info as-button" onClick={() => onNavigate('insights')}>
            You're close to this month's limit in {nearLimit.map((c) => c.name).join(', ')}. Review →
          </button>
        )}

        <section className="card">
          <h2>Pay for</h2>
          <div className="actions fit">
            {categories.slice(0, 7).map((c) => (
              <button key={c.name} type="button" className="action" onClick={() => onPay({ category: c.name })}>
                <span className="action-icon soft"><CategoryIcon name={c.name} /></span>
                <span>{c.name}</span>
              </button>
            ))}
            <Action soft icon="tag" label="Manage" onClick={onManageCategories} />
          </div>
        </section>

        <section className="card">
          <h2>People</h2>
          {contacts.length === 0 ? (
            <p className="muted">People you pay will show up here.</p>
          ) : (
            <div className="actions">
              {contacts.map((p) => (
                <button key={p.upiId} type="button" className="action" onClick={() => onThread(p)} title={p.upiId}>
                  <Avatar name={p.name} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="col">
        <section className="card insight-card">
          <div className="card-head">
            <h2>Money this month</h2>
            <button type="button" className="link" onClick={() => onNavigate('insights')}>Full report</button>
          </div>
          <div className="pair">
            <div><small>Spent</small><strong>{formatMoney(month.spent)}</strong></div>
            <div><small>Received</small><strong className="in">{formatMoney(month.received)}</strong></div>
          </div>
          {month.change !== null && (
            <p className="muted">
              Spending is {month.change === 0 ? 'the same as' : `${Math.abs(month.change)}% ${month.change > 0 ? 'higher than' : 'lower than'}`} last month.
            </p>
          )}
          {top.map((c) => (
            <div key={c.key} className="meter">
              <span><CategoryIcon name={c.key} size={16} /> {c.key}</span>
              <span>{formatMoney(c.amount)}</span>
              <div className="bar"><span className="bar-fill brand-fill" style={{ width: `${(c.amount / month.spent) * 100}%` }} /></div>
            </div>
          ))}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Recent activity</h2>
            {transactions.length > 0 && <button type="button" className="link" onClick={() => onNavigate('history')}>See all</button>}
          </div>
          {transactions.length === 0 ? (
            <p className="empty">No transactions yet. Your payments will appear here.</p>
          ) : (
            <ul className="list">
              {transactions.slice(0, 4).map((t) => <TransactionRow key={t._id} txn={t} userId={user.userId} onOpen={onOpen} />)}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export default Home;
