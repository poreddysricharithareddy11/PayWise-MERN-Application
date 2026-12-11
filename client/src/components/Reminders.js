import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { addReminder, deleteReminder, lookupRecipient } from '../api';
import { ordinal, reminderList } from '../insights';
import { errorMessage, formatMoney, recentPayees, sortCategories } from '../utils';
import { Alert, Avatar, Modal } from './ui';
import { CategoryIcon, Icon } from './icons';

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

const AddReminder = ({ transactions, userId, categories, prefill, onSaved, onCancel }) => {
  const [identifier, setIdentifier] = useState('');
  const [payee, setPayee] = useState(prefill ? { name: prefill.name, upiId: prefill.upiId } : null);
  const [amount, setAmount] = useState(prefill ? String(prefill.amount) : '');
  const [category, setCategory] = useState(prefill?.category || 'Other');
  const [day, setDay] = useState(prefill?.day || 1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) > 0;

  const find = async (target) => {
    if (!target.trim()) return setError('Enter a UPI ID or phone number.');
    setBusy(true);
    setError('');
    try {
      setPayee(await lookupRecipient(target.trim()));
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  };

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await addReminder({ upiId: payee.upiId, amount: Number(amount), category, day: Number(day) });
      toast.success(`Reminder set for ${payee.name}`);
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  if (!payee) {
    return (
      <form className="stack" onSubmit={(e) => { e.preventDefault(); find(identifier); }}>
        <div className="field">
          <label htmlFor="reminder-payee">Who do you pay every month?</label>
          <input id="reminder-payee" value={identifier} onChange={(e) => { setIdentifier(e.target.value); setError(''); }} placeholder="name@upi or 10-digit number" autoComplete="off" autoFocus />
        </div>
        {recentPayees(transactions, userId, 4).map((p) => (
          <button key={p.upiId} type="button" className="row" onClick={() => setPayee(p)}>
            <Avatar name={p.name} />
            <span className="row-main"><strong>{p.name}</strong><small>{p.upiId}</small></span>
            <Icon name="next" size={16} />
          </button>
        ))}
        <Alert>{error}</Alert>
        <div className="button-row">
          <button type="button" className="button ghost" onClick={onCancel}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
        </div>
      </form>
    );
  }

  return (
    <form className="stack" noValidate onSubmit={save}>
      <div className="recipient">
        <Avatar name={payee.name} />
        <span className="row-main"><strong>{payee.name}</strong><small>{payee.upiId}</small></span>
        {!prefill && <button type="button" className="link" onClick={() => setPayee(null)}>Change</button>}
      </div>
      <div className="field">
        <label htmlFor="reminder-amount">Amount</label>
        <div className="amount-input">
          <span aria-hidden="true">₹</span>
          <input id="reminder-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.trim())} placeholder="0" autoComplete="off" autoFocus={!prefill} />
        </div>
        {amount && !valid && <small className="hint error-text">Use a number above zero with at most 2 decimal places.</small>}
      </div>
      <div className="field">
        <label htmlFor="reminder-category">Category</label>
        <select id="reminder-category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {sortCategories(categories).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="reminder-day">Day of the month</label>
        <select id="reminder-day" value={day} onChange={(e) => setDay(Number(e.target.value))}>
          {DAYS.map((d) => <option key={d} value={d}>{ordinal(d)}</option>)}
        </select>
        <small className="hint">Every month. Days after the 28th are not offered so that every month has the day.</small>
      </div>
      <p className="muted">You'll get a one-tap payment on Home when it's due. Nothing is paid automatically: you confirm each payment with your password.</p>
      <Alert>{error}</Alert>
      <div className="button-row">
        <button type="button" className="button ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy || !valid}>Save reminder</button>
      </div>
    </form>
  );
};

const Reminders = ({ reminders, transactions, userId, categories, prefill, onChanged, onClose }) => {
  const [adding, setAdding] = useState(Boolean(prefill) || reminders.length === 0);
  const [error, setError] = useState('');
  const list = reminderList(reminders, transactions, userId);

  const remove = async (r) => {
    setError('');
    try {
      await deleteReminder(r._id);
      toast.info(`Reminder for ${r.name} removed`);
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Modal title="Payment reminders" onClose={onClose}>
      {adding ? (
        <AddReminder
          transactions={transactions}
          userId={userId}
          categories={categories}
          prefill={prefill}
          onSaved={async () => { await onChanged(); setAdding(false); if (prefill) onClose(); }}
          onCancel={() => (reminders.length === 0 || prefill ? onClose() : setAdding(false))}
        />
      ) : (
        <div className="stack">
          <p className="muted">Set up rent, fees and other monthly payments once. When one is due, Home shows it with the amount and category filled in.</p>
          <ul>
            {list.map((r) => (
              <li key={r._id} className="reminder-row">
                <Avatar name={r.name} />
                <span className="row-main">
                  <strong>{r.name}</strong>
                  <small className="with-icon"><CategoryIcon name={r.category} size={14} /> {formatMoney(r.amount)} · {r.category} · every {ordinal(r.day)}</small>
                </span>
                <span className={`status ${r.state}`}>{r.when}</span>
                <button type="button" className="icon-button" aria-label={`Remove reminder for ${r.name}`} onClick={() => remove(r)}><Icon name="close" size={16} /></button>
              </li>
            ))}
          </ul>
          <Alert>{error}</Alert>
          <button type="button" className="button primary" onClick={() => setAdding(true)}>Add a reminder</button>
        </div>
      )}
    </Modal>
  );
};

export default Reminders;
