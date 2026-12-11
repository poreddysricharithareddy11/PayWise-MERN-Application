import React, { useState } from 'react';
import { verifyIdentity } from '../api';
import { errorMessage } from '../utils';
import { Alert, Modal, PasswordInput } from './ui';
import { BiometricButton } from './Biometric';

// Asks for the user's password (checked by the server) before running an action such as a download.
// Usage: const [askPassword, passwordPrompt] = usePasswordGate(userId);
//        askPassword('Download CSV', () => saveFile());   and render {passwordPrompt}
const PasswordPrompt = ({ title, userId, onConfirmed, onClose }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // proof is { password } or { biometric } (fingerprint / Face ID)
  const submit = async (e, proof = { password }) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      await verifyIdentity(proof);
      onConfirmed();
    } catch (err) {
      setError(errorMessage(err, 'Could not check your password.'));
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">Enter your password to download. Your statements stay safe even if someone else picks up your phone or computer.</p>
        <PasswordInput id="gate-password" label="Password" value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
        <Alert>{error}</Alert>
        <div className="button-row">
          <button type="button" className="button ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || !password}>{busy ? 'Checking…' : 'Continue'}</button>
        </div>
        <BiometricButton userId={userId} disabled={busy} onError={setError} onProof={(proof) => submit(null, proof)} />
      </form>
    </Modal>
  );
};

export const usePasswordGate = (userId) => {
  const [pending, setPending] = useState(null);
  const ask = (title, action) => setPending({ title, action });
  const prompt = pending && (
    <PasswordPrompt
      title={pending.title}
      userId={userId}
      onClose={() => setPending(null)}
      onConfirmed={() => {
        const { action } = pending;
        setPending(null);
        // after the prompt has closed, so it is not part of a printout
        setTimeout(action, 60);
      }}
    />
  );
  return [ask, prompt];
};

// Printing is allowed only after the password check: without this class the page prints a notice instead
export const printWithPermission = () => {
  document.body.classList.add('print-allowed');
  const done = () => document.body.classList.remove('print-allowed');
  window.addEventListener('afterprint', done, { once: true });
  window.print();
};

export const saveFile = (content, filename, type = 'text/csv') => {
  // The BOM makes Excel read CSV files as UTF-8
  const url = URL.createObjectURL(new Blob(['﻿', content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
