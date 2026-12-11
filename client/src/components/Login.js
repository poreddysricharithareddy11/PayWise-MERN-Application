import React, { useState } from 'react';
import { login } from '../api';
import { errorMessage } from '../utils';
import { Alert, PasswordInput } from './ui';

const Login = ({ setUser, onSwitchToRegister, onForgotPassword, initialIdentifier = '', notice }) => {
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { token, user } = await login({ identifier: identifier.trim(), password });
      localStorage.setItem('token', token);
      setUser(user);
    } catch (err) {
      setError(errorMessage(err, 'Login failed.'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="stack">
      <h2>Login</h2>
      <p className="muted">Welcome back. Sign in to manage your money.</p>
      <Alert tone="info">{notice}</Alert>
      <div className="field">
        <label htmlFor="identifier">UPI ID or phone number</label>
        <input
          id="identifier"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="name@upi or 10-digit number"
          autoComplete="username"
          required
        />
      </div>
      <PasswordInput id="password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
      {onForgotPassword && (
        <button type="button" className="link forgot-link" onClick={onForgotPassword}>Forgot password?</button>
      )}
      <Alert>{error}</Alert>
      <button type="submit" className="button primary" disabled={busy}>
        {busy ? 'Signing in…' : 'Login'}
      </button>
      <p className="switch">
        New to PayWise?{' '}
        <button type="button" className="link" onClick={onSwitchToRegister}>Create an account</button>
      </p>
    </form>
  );
};

export default Login;
