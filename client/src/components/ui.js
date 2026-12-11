import React, { useEffect, useRef, useState } from 'react';
import { describeTransaction, formatMoney, initials } from '../utils';
import { Icon } from './icons';

export const PasswordInput = ({ id, label, value, onChange, autoComplete, autoFocus }) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-group">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          required
        />
        <button type="button" className="input-addon" onClick={() => setVisible((v) => !v)} aria-pressed={visible}>
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  );
};

export const Modal = ({ title, onClose, className = '', children }) => {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const opener = document.activeElement;
    ref.current.focus();
    const onKey = (e) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, []);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className}`.trim()} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Alert = ({ children, tone = 'error' }) =>
  children ? <div className={`alert alert-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div> : null;

// The colour is picked from the name, so each person is easy to recognise
export const Avatar = ({ name = '' }) => {
  const tone = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 6;
  return <span className={`avatar tone-${tone}`} aria-hidden="true">{initials(name)}</span>;
};

export const LimitBar = ({ spent, limit }) => {
  const ratio = limit > 0 ? spent / limit : 0;
  const tone = ratio > 1 ? 'over' : ratio >= 0.8 ? 'near' : 'ok';
  return (
    <div
      className="bar"
      role="progressbar"
      aria-label="Spending limit used"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, Math.round(ratio * 100))}
    >
      <span className={`bar-fill ${tone}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
    </div>
  );
};

export const TransactionRow = ({ txn, userId, onOpen }) => {
  const { sent, name } = describeTransaction(txn, userId);
  const when = new Date(txn.timestamp).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <li>
      <button type="button" className="row" onClick={() => onOpen(txn._id)}>
        <span className={`direction ${sent ? 'out' : 'in'}`}><Icon name={sent ? 'out' : 'in'} size={20} /></span>
        <span className="row-main">
          <small>{sent ? 'Paid to' : 'Received from'}</small>
          <strong>{name}</strong>
          <small>{when} · {txn.category}{txn.via === 'autopay' ? ' · AutoPay' : ''}</small>
        </span>
        <span className={`amount ${sent ? '' : 'in'}`}>
          {sent ? '' : '+'}
          {formatMoney(txn.amount)}
        </span>
      </button>
    </li>
  );
};
