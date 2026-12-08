import React, { useState } from 'react';
import { dayLabel, describeTransaction, formatMoney, toCsv } from '../utils';
import { TransactionRow } from './ui';

const TransactionHistory = ({ transactions, currentUserId, onOpen, initialCategory = '' }) => {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [category, setCategory] = useState(initialCategory);

  const categories = [...new Set(transactions.map((t) => t.category))].sort();
  const needle = query.trim().toLowerCase();
  const visible = transactions.filter((txn) => {
    const { sent, name, upiId } = describeTransaction(txn, currentUserId);
    return (
      (type === 'all' || (type === 'sent') === sent) &&
      (!category || txn.category === category) &&
      (!needle || [name, upiId, txn.category, String(txn.amount)].some((v) => String(v).toLowerCase().includes(needle)))
    );
  });
  const total = (sentByMe) =>
    visible.filter((t) => describeTransaction(t, currentUserId).sent === sentByMe).reduce((sum, t) => sum + t.amount, 0);

  const days = visible.reduce((groups, txn) => {
    const label = dayLabel(txn.timestamp);
    if (groups[groups.length - 1]?.label !== label) groups.push({ label, items: [] });
    groups[groups.length - 1].items.push(txn);
    return groups;
  }, []);

  const exportCsv = () => {
    // The BOM makes Excel read the file as UTF-8
    const url = URL.createObjectURL(new Blob(['﻿', toCsv(visible, currentUserId)], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'paywise-transactions.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2>Transaction history</h2>
        <button type="button" className="button ghost small" onClick={exportCsv} disabled={visible.length === 0}>Export CSV</button>
      </div>

      <div className="filters">
        <input type="search" aria-label="Search transactions" placeholder="Search name, UPI ID, amount…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="segmented" role="group" aria-label="Filter by type">
          {['all', 'sent', 'received'].map((t) => (
            <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
          ))}
        </div>
        <select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      <p className="muted">
        {visible.length} of {transactions.length} · <span className="out">Sent {formatMoney(total(true))}</span> ·{' '}
        <span className="in">Received {formatMoney(total(false))}</span>
      </p>

      {visible.length === 0 ? (
        <p className="empty">{transactions.length === 0 ? 'No transactions yet.' : 'Nothing matches these filters.'}</p>
      ) : (
        days.map((day) => (
          <div key={day.label}>
            <h3 className="day">{day.label}</h3>
            <ul className="list">
              {day.items.map((t) => <TransactionRow key={t._id} txn={t} userId={currentUserId} onOpen={onOpen} />)}
            </ul>
          </div>
        ))
      )}
    </section>
  );
};

export default TransactionHistory;
