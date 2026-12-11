import React, { useEffect, useState } from 'react';
import { login } from '../api';
import { biometricError, biometricSupported, deviceAccounts, logInWithBiometric, methodName, rememberDevice } from '../biometric';
import { Icon } from './icons';
import { errorMessage } from '../utils';
import { Alert, PasswordInput } from './ui';

const Login = ({ setUser, onSwitchToRegister, onForgotPassword, initialIdentifier = '', notice }) => {
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Only offered when someone set up fingerprint / Face ID on this device
  const [biometric, setBiometric] = useState(false);

  useEffect(() => {
    let live = true;
    if (deviceAccounts().length) biometricSupported().then((ok) => live && setBiometric(ok));
    return () => { live = false; };
  }, []);

  const signedIn = ({ token, user }) => {
    localStorage.setItem('token', token);
    setUser(user);
  };

  const biometricLogin = async () => {
    setError('');
    setBusy(true);
    try {
      const result = await logInWithBiometric();
      const known = deviceAccounts().find((a) => a.upiId === result.user.upiId);
      if (!known) rememberDevice(result.user);
      signedIn(result);
    } catch (err) {
      setError(biometricError(err));
      setBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      signedIn(await login({ identifier: identifier.trim(), password }));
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
      {biometric && (
        <>
          <div className="or"><span>or</span></div>
          <button type="button" className="button ghost biometric-button" disabled={busy} onClick={biometricLogin}>
            <Icon name="fingerprint" /> Log in with {methodName()}
          </button>
        </>
      )}
      <p className="switch">
        New to PayWise?{' '}
        <button type="button" className="link" onClick={onSwitchToRegister}>Create an account</button>
      </p>
    </form>
  );
};

export default Login;
