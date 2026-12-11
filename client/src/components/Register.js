import React, { useState } from 'react';
import { register } from '../api';
import { errorMessage } from '../utils';
import { Alert, PasswordInput } from './ui';

const Register = ({ onRegisterSuccess, onSwitchToLogin }) => {
  const [form, setForm] = useState({ name: '', email: '', upiId: '', phone: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const mismatch = form.confirm !== '' && form.password !== form.confirm;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const name = form.name.trim();
    const upiId = form.upiId.trim();
    const phone = form.phone.trim();
    const email = form.email.trim();
    if (!name) return setError('Enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Enter a valid email address.');
    if (!/^[^\s@]+@[^\s@]+$/.test(upiId)) return setError('A UPI ID looks like name@bank.');
    if (!/^\d{10}$/.test(phone)) return setError('Enter a 10-digit phone number.');
    // Any password the user chooses is accepted; it only has to be typed the same twice
    if (form.password !== form.confirm) return setError('Passwords do not match.');

    setBusy(true);
    try {
      await register({ name, email, upiId, phone, password: form.password });
      onRegisterSuccess(upiId);
    } catch (err) {
      setError(errorMessage(err, 'Registration failed.'));
      setBusy(false);
    }
  };

  const text = (key, label, props) => (
    <div className="field">
      <label htmlFor={key}>{label}</label>
      <input id={key} value={form[key]} onChange={(e) => set(key)(e.target.value)} required {...props} />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="stack" noValidate>
      <h2>Create account</h2>
      <p className="muted">It takes less than a minute.</p>
      {text('name', 'Full name', { autoComplete: 'name' })}
      {text('email', 'Email', { type: 'email', placeholder: 'you@gmail.com', autoComplete: 'email' })}
      <small className="hint">If you forget your password, a reset link is sent here.</small>
      {text('upiId', 'UPI ID', { placeholder: 'name@upi', autoComplete: 'off' })}
      {text('phone', 'Phone number', { type: 'tel', inputMode: 'numeric', maxLength: 10, autoComplete: 'tel-national' })}
      <PasswordInput id="new-password" label="Password" value={form.password} onChange={set('password')} autoComplete="new-password" />
      <PasswordInput id="confirm-password" label="Confirm password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
      {mismatch && <small className="hint error-text">Passwords do not match yet.</small>}
      <Alert>{error}</Alert>
      <button type="submit" className="button primary" disabled={busy}>
        {busy ? 'Creating…' : 'Register'}
      </button>
      <p className="switch">
        Already have an account?{' '}
        <button type="button" className="link" onClick={onSwitchToLogin}>Log in</button>
      </p>
    </form>
  );
};

export default Register;
