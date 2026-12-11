import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { biometricDevices, biometricRemove } from '../api';
import {
  biometricError, biometricProof, biometricSupported, forgetDevice, isSetUpHere, setUpBiometric, thisDeviceCredential,
} from '../biometric';
import { errorMessage } from '../utils';
import { Alert, Modal, PasswordInput } from './ui';
import { Icon } from './icons';

// True when this user set up fingerprint / Face ID on this device and the browser can use it
export const useBiometricReady = (userId) => {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    if (!isSetUpHere(userId)) {
      setReady(false);
      return undefined;
    }
    biometricSupported().then((ok) => live && setReady(ok));
    return () => { live = false; };
  }, [userId]);
  return [ready, setReady];
};

// "Use fingerprint or Face ID": only shown if it is set up on this device. The password always works too.
// onProof receives { biometric } to send to the server instead of the password.
export const BiometricButton = ({ userId, label = 'Use fingerprint or Face ID', disabled, onProof, onError, className = 'button ghost' }) => {
  const [ready, setReady] = useBiometricReady(userId);
  const [busy, setBusy] = useState(false);
  if (!ready) return null;

  const click = async () => {
    setBusy(true);
    onError('');
    let proof;
    try {
      proof = await biometricProof();
    } catch (err) {
      // set up on this device, but removed from the account (for example from another device)
      if (err?.response?.status === 400 && /not set up/i.test(errorMessage(err))) {
        forgetDevice(userId);
        setReady(false);
      }
      onError(biometricError(err));
      setBusy(false);
      return;
    }
    try {
      await onProof({ biometric: proof });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className={`${className} biometric-button`} disabled={disabled || busy} onClick={click}>
      <Icon name="fingerprint" /> {busy ? 'Waiting for fingerprint or Face ID…' : label}
    </button>
  );
};

const when = (date) => (date ? new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

// Profile → Fingerprint and Face ID
export const BiometricSettings = ({ user, onClose }) => {
  const [supported, setSupported] = useState(null);
  const [devices, setDevices] = useState(null);
  const [here, setHere] = useState(isSetUpHere(user.userId));
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    biometricSupported().then(setSupported);
    biometricDevices()
      .then((list) => {
        setDevices(list);
        // turned off from another device: forget it here too
        const mine = thisDeviceCredential(user.userId);
        if (mine && !list.some((d) => d.credentialId === mine)) {
          forgetDevice(user.userId);
          setHere(false);
        }
      })
      .catch((err) => setError(errorMessage(err, 'Could not load your devices.')));
  }, [user.userId]);

  const setUp = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await setUpBiometric(user, password);
      setPassword('');
      setHere(true);
      setDevices(await biometricDevices());
      toast.success(result.already ? 'Fingerprint or Face ID is on for this device' : 'Fingerprint or Face ID is set up on this device');
    } catch (err) {
      setError(biometricError(err));
    }
    setBusy(false);
  };

  const remove = async (device) => {
    setError('');
    try {
      setDevices(await biometricRemove(device.id));
      if (device.credentialId === thisDeviceCredential(user.userId)) {
        forgetDevice(user.userId);
        setHere(false);
      }
      toast.info(`Fingerprint and Face ID turned off for ${device.label}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const turnOffHere = async () => {
    const mine = devices?.find((d) => d.credentialId === thisDeviceCredential(user.userId));
    if (mine) return remove(mine);
    forgetDevice(user.userId);
    setHere(false);
    toast.info('Fingerprint and Face ID turned off on this device');
  };

  return (
    <Modal title="Fingerprint and Face ID" onClose={onClose}>
      <div className="stack">
        <p className="muted">
          Log in, pay and download statements with your fingerprint or face instead of typing your password.
          Your phone or computer checks it; PayWise never sees your fingerprint or face. You can always use your password instead.
        </p>
        {supported === false && !here && (
          <Alert tone="info">This device or browser has no fingerprint or Face ID that PayWise can use. You can keep using your password.</Alert>
        )}
        {here ? (
          <div className="autopay-box stack">
            <strong><Icon name="fingerprint" /> On for this device</strong>
            <small className="hint">When you log in, pay or download, choose "Use fingerprint or Face ID", or type your password as usual.</small>
            <button type="button" className="button ghost" onClick={turnOffHere}>Turn off on this device</button>
          </div>
        ) : supported && (
          <form className="autopay-box stack" onSubmit={setUp}>
            <strong>Set up on this device</strong>
            <PasswordInput id="biometric-password" label="Your password, to confirm it's you" value={password} onChange={setPassword} autoComplete="current-password" />
            <button type="submit" className="button primary" disabled={busy || !password}>
              {busy ? 'Follow the steps on your device…' : 'Set up fingerprint or Face ID'}
            </button>
          </form>
        )}
        <Alert>{error}</Alert>
        {devices && devices.length > 0 && (
          <>
            <h3>Devices with fingerprint or Face ID</h3>
            <ul className="device-list">
              {devices.map((d) => (
                <li key={d.id} className="row">
                  <span className="row-main">
                    <strong>{d.label}{d.credentialId === thisDeviceCredential(user.userId) ? ' (this device)' : ''}</strong>
                    <small>Added {when(d.createdAt)}{d.lastUsedAt ? ` · last used ${when(d.lastUsedAt)}` : ''}</small>
                  </span>
                  <button type="button" className="link" onClick={() => remove(d)}>Remove</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
};
