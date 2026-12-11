import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { addReminder, deleteReminder, lookupRecipient, setAutopay } from '../api';
import { ordinal, reminderList } from '../insights';
import { errorMessage, formatMoney, recentPayees, sortCategories } from '../utils';
import { Alert, Avatar, Modal, PasswordInput } from './ui';
import { CategoryIcon, Icon } from './icons';
import { BiometricButton } from './Biometric';
import { methodName } from '../biometric';

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

const AddReminder = ({ transactions, userId, categories, prefill, onSaved, onCancel }) => {
  const [identifier, setIdentifier] = useState('');
  const [payee, setPayee] = useState(prefill ? { name: prefill.name, upiId: prefill.upiId } : null);
  const [amount, setAmount] = useState(prefill ? String(prefill.amount) : '');
  const [category, setCategory] = useState(prefill?.category || 'Other');
  const [day, setDay] = useState(prefill?.day || 1);
  const [autopay, setAutopayOn] = useState(false);
  const [password, setPassword] = useState('');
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

  // proof is { password } or { biometric } (fingerprint / Face ID), only needed for AutoPay
  const save = async (e, proof = { password }) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      await addReminder({ upiId: payee.upiId, amount: Number(amount), category, day: Number(day), ...(autopay && { autopay: true, ...proof }) });
      toast.success(autopay ? `AutoPay set up for ${payee.name}` : `Reminder set for ${payee.name}`);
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
      <div className="autopay-box stack">
        <label className="check">
          <input type="checkbox" checked={autopay} onChange={(e) => setAutopayOn(e.target.checked)} />
          <span>Pay automatically (AutoPay)</span>
        </label>
        {autopay ? (
          <>
            <small className="hint">
              PayWise will pay {valid ? formatMoney(Number(amount)) : 'this amount'} to {payee.name} on the {ordinal(day)} of every month from your balance, without asking again.
              If you've already paid them for {category} that month, it is skipped. You can turn AutoPay off any time.
            </small>
            <PasswordInput id="autopay-password" label="Your password, to authorise AutoPay" value={password} onChange={setPassword} autoComplete="current-password" />
            <BiometricButton userId={userId} label={`Set up AutoPay with ${methodName()}`} disabled={busy || !valid} onError={setError} onProof={(proof) => save(null, proof)} />
          </>
        ) : (
          <small className="hint">Off: you'll get a one-tap payment on Home when it's due, and confirm it with your password.</small>
        )}
      </div>
      <Alert>{error}</Alert>
      <div className="button-row">
        <button type="button" className="button ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy || !valid || (autopay && !password)}>{autopay ? 'Set up AutoPay' : 'Save reminder'}</button>
      </div>
    </form>
  );
};

// Turning AutoPay on for an existing reminder: the user authorises it with their password
const AutopayConfirm = ({ reminder, userId, onDone, onCancel }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e, proof = { password }) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      await setAutopay(reminder._id, true, proof);
      toast.success(`AutoPay is on for ${reminder.name}`);
      await onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <form className="autopay-box stack" onSubmit={submit}>
      <strong>Turn on AutoPay for {reminder.name}?</strong>
      <small className="hint">
        PayWise will pay {formatMoney(reminder.amount)} for {reminder.category} on the {ordinal(reminder.day)} of every month from your balance, without asking again.
        If the {ordinal(reminder.day)} has already passed this month, it starts next month.
      </small>
      <PasswordInput id={`autopay-${reminder._id}`} label="Your password" value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
      <Alert>{error}</Alert>
      <div className="button-row">
        <button type="button" className="button ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy || !password}>Turn on AutoPay</button>
      </div>
      <BiometricButton userId={userId} label={`Turn on with ${methodName()}`} disabled={busy} onError={setError} onProof={(proof) => submit(null, proof)} />
    </form>
  );
};

const Reminders = ({ reminders, transactions, userId, categories, prefill, onChanged, onClose }) => {
  const [adding, setAdding] = useState(Boolean(prefill) || reminders.length === 0);
  const [confirming, setConfirming] = useState('');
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

  const turnOff = async (r) => {
    setError('');
    try {
      await setAutopay(r._id, false);
      toast.info(`AutoPay is off for ${r.name}. You'll get a reminder instead.`);
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Modal title="Reminders and AutoPay" onClose={onClose}>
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
          <p className="muted">Set up rent, fees and other monthly payments once. Pay them with one tap when they're due, or turn on AutoPay and PayWise pays them on the day.</p>
          <ul>
            {list.map((r) => (
              <li key={r._id} className="reminder-item">
                <div className="reminder-row">
                  <Avatar name={r.name} />
                  <span className="row-main">
                    <strong>{r.name}</strong>
                    <small className="with-icon"><CategoryIcon name={r.category} size={14} /> {formatMoney(r.amount)} · {r.category} · every {ordinal(r.day)}</small>
                  </span>
                  <span className={`status ${r.state}`}>{r.when}</span>
                  <button type="button" className="icon-button" aria-label={`Remove reminder for ${r.name}`} onClick={() => remove(r)}><Icon name="close" size={16} /></button>
                </div>
                <div className="reminder-actions">
                  {r.autopay ? (
                    <>
                      <span className="chip">AutoPay on</span>
                      <button type="button" className="link" onClick={() => turnOff(r)}>Turn off AutoPay</button>
                    </>
                  ) : confirming !== r._id && (
                    <button type="button" className="link" onClick={() => { setError(''); setConfirming(r._id); }}>Turn on AutoPay</button>
                  )}
                </div>
                {confirming === r._id && !r.autopay && (
                  <AutopayConfirm reminder={r} userId={userId} onDone={async () => { await onChanged(); setConfirming(''); }} onCancel={() => setConfirming('')} />
                )}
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
