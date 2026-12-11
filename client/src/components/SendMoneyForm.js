import React, { useCallback, useEffect, useRef, useState } from 'react';
import { lookupRecipient, sendMoney } from '../api';
import { payeeHabits, recentDuplicate } from '../insights';
import { amountProblem, errorMessage, formatMoney, limitState, recentPayees, requestIdFor, clearRequestId, sortCategories } from '../utils';
import { Alert, Avatar, LimitBar, PasswordInput } from './ui';
import { CategoryIcon, Icon } from './icons';
import { BiometricButton } from './Biometric';
import { methodName } from '../biometric';

const STEPS = ['Recipient', 'Amount', 'Confirm'];

const SendMoneyForm = ({ user, account, transactions, initialRecipient, initialCategory = 'Other', initialAmount = '', initialAmountNote = '', mode, onScan, onTransactionSuccess, onManageCategories, onDone }) => {
  const [step, setStep] = useState(0);
  const [identifier, setIdentifier] = useState(initialRecipient || '');
  const [recipient, setRecipient] = useState(null);
  const [amount, setAmount] = useState(initialAmount);
  const [category, setCategory] = useState(initialCategory);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const busyRef = useRef(false); // blocks a second submit before React re-renders
  const [habit, setHabit] = useState(undefined); // what you usually pay this person; null if you never have
  const [autoCategory, setAutoCategory] = useState('');
  const touched = useRef(false); // true once you pick a category yourself
  const latest = useRef({});

  const categories = sortCategories(account.categories);
  const selected = categories.find((c) => c.name === category) || categories.find((c) => c.name === 'Other');
  const chosen = selected?.name || 'Other';
  const value = Number(amount) || 0;
  const problem = amountProblem(amount, account.balance);
  const projected = (selected?.spent || 0) + value;
  const overLimit = limitState(projected, selected?.limit) === 'over';
  const nearLimit = limitState(projected, selected?.limit) === 'near';
  const payees = recentPayees(transactions, user.userId);
  latest.current = { transactions, userId: user.userId, categories, initialCategory };
  const usual = (habit?.amounts || []).filter((a) => a <= account.balance);
  const duplicate = step === 2 && recipient ? recentDuplicate(transactions, user.userId, recipient.upiId, value) : null;

  const findRecipient = useCallback(async (raw) => {
    const target = raw.trim();
    if (!target) return setError('Enter a UPI ID or phone number.');
    setError('');
    setBusy(true);
    try {
      const found = await lookupRecipient(target);
      const { transactions: history, userId, categories: names, initialCategory: preset } = latest.current;
      const known = payeeHabits(history, userId, found.upiId);
      setHabit(known);
      // use the category you usually pay this person for, unless you chose one already
      if (!touched.current && preset === 'Other' && known && names.some((c) => c.name === known.category)) {
        setCategory(known.category);
        setAutoCategory(known.category);
      }
      setIdentifier(target);
      setRecipient(found);
      setStep(1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  // Arriving from "Pay again" skips straight to the amount
  useEffect(() => {
    if (initialRecipient) findRecipient(initialRecipient);
  }, [initialRecipient, findRecipient]);

  // proof is { password } or, with fingerprint / Face ID, { biometric }
  const submitPayment = async (e, proof = { password }) => {
    e?.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    const details = { receiverIdentifier: recipient.upiId, amount: value, category: chosen };
    try {
      const requestId = requestIdFor(user.userId, details);
      const result = await sendMoney({ senderId: user.userId, ...details, ...proof, requestId });
      clearRequestId(user.userId);
      setPassword('');
      setReceipt({
        ...result,
        recipient,
        overLimit: overLimit && !result.duplicate ? { category: chosen, limit: selected.limit } : null,
        nearLimit: nearLimit && !result.duplicate ? chosen : '',
      });
      onTransactionSuccess();
    } catch (err) {
      const status = err.response?.status;
      setError(
        !status || status >= 500
          ? "We couldn't confirm this payment. Check your connection and press Pay again — you won't be charged twice."
          : errorMessage(err)
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const reset = () => {
    setStep(0);
    setIdentifier('');
    setRecipient(null);
    setAmount('');
    setCategory('Other');
    setHabit(undefined);
    setAutoCategory('');
    touched.current = false;
    setPassword('');
    setError('');
    setReceipt(null);
  };

  if (receipt) {
    const { transaction } = receipt;
    return (
      <section className="card flow receipt" aria-live="polite">
        <div className="tick"><Icon name="check" size={34} /></div>
        <h2>Money transferred successfully!</h2>
        <p className="big">{formatMoney(transaction.amount)}</p>
        <p>to {receipt.recipient.name} <span className="muted">({receipt.recipient.upiId})</span></p>
        <dl>
          <dt>Category</dt><dd>{transaction.category}</dd>
          <dt>When</dt><dd>{new Date(transaction.timestamp).toLocaleString('en-IN')}</dd>
          <dt>Reference</dt><dd className="mono">{transaction._id}</dd>
        </dl>
        {receipt.duplicate && <Alert tone="info">This payment had already gone through, so you were not charged again.</Alert>}
        {receipt.overLimit && (
          <Alert tone="warning">You're now over your {formatMoney(receipt.overLimit.limit)} monthly limit for {receipt.overLimit.category}.</Alert>
        )}
        {receipt.nearLimit && <Alert tone="info">You've now used 80% or more of this month's {receipt.nearLimit} limit.</Alert>}
        <div className="button-row">
          <button type="button" className="button ghost" onClick={reset}>Send another</button>
          <button type="button" className="button primary" onClick={onDone}>Done</button>
        </div>
      </section>
    );
  }

  return (
    <section className="card flow">
      <h2>{initialCategory !== 'Other' ? `Pay for ${initialCategory}` : 'Send money'}</h2>
      <ol className="steps">
        {STEPS.map((label, i) => (
          <li key={label} className={i === step ? 'current' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <span>{i < step ? <Icon name="check" size={14} /> : i + 1}</span> {label}
          </li>
        ))}
      </ol>

      {step > 0 && recipient && (
        <div className="recipient">
          <Avatar name={recipient.name} />
          <span className="row-main">
            <strong>{recipient.name}</strong>
            <small>{recipient.upiId}</small>
          </span>
          <button type="button" className="link" disabled={busy} onClick={() => { setStep(0); setError(''); if (amount === initialAmount) setAmount(''); }}>Change</button>
        </div>
      )}

      {step === 0 && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); findRecipient(identifier); }}>
          <button type="button" className="button ghost" onClick={onScan}><Icon name="scan" size={18} /> Scan QR code</button>
          <div className="field">
            <label htmlFor="receiver">{mode === 'phone' ? 'Receiver phone number' : mode === 'upi' ? 'Receiver UPI ID' : 'Receiver UPI ID or phone number'}</label>
            <input
              id="receiver"
              value={identifier}
              onChange={(e) => { setIdentifier(e.target.value); setError(''); }}
              placeholder={mode === 'phone' ? '10-digit number' : mode === 'upi' ? 'name@upi' : 'name@upi or 10-digit number'}
              inputMode={mode === 'phone' ? 'numeric' : mode === 'upi' ? 'email' : 'text'}
              autoComplete="off"
              autoFocus
            />
          </div>
          {payees.length > 0 && (
            <div role="group" aria-label="Recent recipients">
              <span className="label">Recent</span>
              {payees.map((p) => (
                <button key={p.upiId} type="button" className="row" disabled={busy} onClick={() => findRecipient(p.upiId)}>
                  <Avatar name={p.name} />
                  <span className="row-main"><strong>{p.name}</strong><small>{p.upiId}</small></span>
                  <Icon name="next" size={16} />
                </button>
              ))}
            </div>
          )}
          <Alert>{error}</Alert>
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
        </form>
      )}

      {step === 1 && (
        <form className="stack" noValidate onSubmit={(e) => { e.preventDefault(); if (!problem) { setError(''); setStep(2); } }}>
          {habit === null && <Alert tone="info">You haven't paid {recipient.name} before. Check that the name and UPI ID above are right.</Alert>}
          <div className="field">
            <label htmlFor="amount">Amount</label>
            <div className="amount-input">
              <span aria-hidden="true">₹</span>
              <input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.trim())} placeholder="0" autoComplete="off" autoFocus />
            </div>
            <small className={amount && problem ? 'hint error-text' : 'hint'} aria-live="polite">
              {amount && problem ? problem : `Available: ${formatMoney(account.balance)}`}
            </small>
            {initialAmount && amount === initialAmount && <small className="hint">{initialAmountNote || 'Amount filled in. Check it before paying.'}</small>}
          </div>
          <div className="chips">
            {usual.map((quick) => (
              <button key={`usual-${quick}`} type="button" className="chip usual" title={`You've paid ${recipient.name} this before`} onClick={() => setAmount(String(quick))}>{formatMoney(quick)}</button>
            ))}
            {[100, 500, 1000, 2000].filter((quick) => !usual.includes(quick)).map((quick) => (
              <button key={quick} type="button" className="chip" disabled={quick > account.balance} onClick={() => setAmount(String(quick))}>₹{quick}</button>
            ))}
          </div>
          {usual.length > 0 && <small className="hint">Highlighted: amounts you've paid {recipient.name} before.</small>}

          <div className="field">
            <span className="label" id="category-label">Category</span>
            <div className="chips" role="group" aria-labelledby="category-label">
              {categories.map((c) => (
                <button key={c.name} type="button" className={c.name === chosen ? 'chip selected' : 'chip'} aria-pressed={c.name === chosen} onClick={() => { touched.current = true; setAutoCategory(''); setCategory(c.name); }}>
                  <CategoryIcon name={c.name} size={16} /> {c.name}
                </button>
              ))}
              <button type="button" className="chip dashed" onClick={onManageCategories}>+ Manage</button>
            </div>
            {autoCategory && autoCategory === chosen && <small className="hint">Chosen because that's what you usually pay {recipient.name} for. Change it if this payment is different.</small>}
          </div>

          {selected?.limit > 0 && (
            <div className={overLimit ? 'limit-preview over' : 'limit-preview'}>
              <LimitBar spent={projected} limit={selected.limit} />
              <small>
                {overLimit
                  ? `This takes ${chosen} ${formatMoney(projected - selected.limit)} over its ${formatMoney(selected.limit)} limit for this month.`
                  : `${nearLimit ? 'Close to your limit. ' : ''}${chosen}: ${formatMoney(projected)} of ${formatMoney(selected.limit)} this month after this payment.`}
              </small>
            </div>
          )}
          <button type="submit" className="button primary" disabled={Boolean(problem)}>Continue</button>
        </form>
      )}

      {step === 2 && (
        <form className="stack" onSubmit={submitPayment}>
          <dl>
            <dt>You're sending</dt><dd className="big">{formatMoney(value)}</dd>
            <dt>Category</dt><dd>{chosen}</dd>
            <dt>Balance after</dt><dd>{formatMoney(Math.max(0, account.balance - value))}</dd>
          </dl>
          {duplicate && (
            <Alert tone="warning">
              You paid {recipient.name} {formatMoney(duplicate.amount)} {(() => { const m = Math.max(1, Math.round((Date.now() - new Date(duplicate.timestamp)) / 60000)); return `about ${m} minute${m === 1 ? '' : 's'} ago`; })()}. Only go ahead if you mean to pay again.
            </Alert>
          )}
          {overLimit && <Alert tone="warning">This payment goes over your monthly {chosen} limit. You can still send it.</Alert>}
          <PasswordInput id="pay-password" label="Your password" value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
          <Alert>{error}</Alert>
          <div className="button-row">
            <button type="button" className="button ghost" disabled={busy} onClick={() => { setStep(1); setError(''); }}>Back</button>
            <button type="submit" className="button primary" disabled={busy || !password}>
              {busy ? 'Sending…' : `Pay ${formatMoney(value)}`}
            </button>
          </div>
          <BiometricButton
            userId={user.userId}
            label={`Pay ${formatMoney(value)} with ${methodName()}`}
            disabled={busy}
            onError={setError}
            onProof={(proof) => submitPayment(null, proof)}
          />
        </form>
      )}
    </section>
  );
};

export default SendMoneyForm;
