import React, { useState } from 'react';
import { forgotPassword, resetPassword } from '../api';
import { errorMessage } from '../utils';
import { Alert, PasswordInput } from './ui';

// Step 1: ask for the account, and the server emails a reset link to its registered email
export const ForgotPassword = ({ initialIdentifier = '', onBack }) => {
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      setSent((await forgotPassword(identifier.trim())).msg);
    } catch (err) {
      setError(errorMessage(err, 'Could not send the reset link.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack">
      <h2>Forgot password</h2>
      <p className="muted">Enter your email, UPI ID or phone number. We'll email a link to set a new password.</p>
      <div className="field">
        <label htmlFor="reset-identifier">Email, UPI ID or phone number</label>
        <input
          id="reset-identifier"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="you@gmail.com, name@upi or 10-digit number"
          autoComplete="username"
          required
        />
      </div>
      <Alert tone="success">{sent && `${sent} Check your spam folder too.`}</Alert>
      <Alert>{error}</Alert>
      <button type="submit" className="button primary" disabled={busy || !identifier.trim()}>
        {busy ? 'Sending…' : sent ? 'Send again' : 'Send reset link'}
      </button>
      <p className="switch">
        Remembered it?{' '}
        <button type="button" className="link" onClick={onBack}>Back to login</button>
      </p>
    </form>
  );
};

// Step 2: opened from the emailed link; sets the new password
export const ResetPassword = ({ token, onDone, onCancel }) => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mismatch = confirm !== '' && password !== confirm;

  const submit = async (e) => {
    e.preventDefault();
    if (password !== confirm) return setError('Passwords do not match.');
    setError('');
    setBusy(true);
    try {
      onDone((await resetPassword(token, password)).msg);
    } catch (err) {
      setError(errorMessage(err, 'Could not change your password.'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="stack">
      <h2>Set a new password</h2>
      <p className="muted">Choose a new password for your PayWise account.</p>
      <PasswordInput id="reset-password" label="New password" value={password} onChange={setPassword} autoComplete="new-password" autoFocus />
      <PasswordInput id="reset-confirm" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      {mismatch && <small className="hint error-text">Passwords do not match yet.</small>}
      <Alert>{error}</Alert>
      <button type="submit" className="button primary" disabled={busy || !password || !confirm}>
        {busy ? 'Saving…' : 'Save new password'}
      </button>
      <p className="switch">
        <button type="button" className="link" onClick={onCancel}>Back to login</button>
      </p>
    </form>
  );
};
