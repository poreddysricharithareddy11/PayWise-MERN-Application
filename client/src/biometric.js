// Fingerprint / Face ID with passkeys (WebAuthn). The phone or computer checks the finger or face;
// PayWise only receives a signed "yes" from the device, never the fingerprint or face itself.
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import {
  biometricConfirmOptions, biometricLogin, biometricLoginOptions, biometricRegister, biometricRegisterOptions,
} from './api';
import { errorMessage } from './utils';

// Which accounts have fingerprint / Face ID set up on this device: { [userId]: { name, upiId, credentialId } }
const KEY = 'paywise.biometric';

const read = () => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
};
const write = (value) => localStorage.setItem(KEY, JSON.stringify(value));

export const isSetUpHere = (userId) => Boolean(userId && read()[userId]);
export const deviceAccounts = () => Object.values(read());
export const thisDeviceCredential = (userId) => read()[userId]?.credentialId || '';
export const rememberDevice = (user, credentialId = '') =>
  write({ ...read(), [user.userId]: { name: user.name, upiId: user.upiId, credentialId } });
export const forgetDevice = (userId) => {
  const all = read();
  delete all[userId];
  write(all);
};

// True if this browser can use the device's own fingerprint, face or screen lock
export const biometricSupported = async () => {
  if (!browserSupportsWebAuthn()) return false;
  try {
    return await platformAuthenticatorIsAvailable();
  } catch {
    return false;
  }
};

export const deviceLabel = () => {
  const ua = navigator.userAgent || '';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Mac OS X/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/Linux/.test(ua)) return 'Linux computer';
  return 'This device';
};

// A readable message for anything that went wrong (server or device)
export const biometricError = (err) => {
  if (err?.response || err?.request) return errorMessage(err);
  if (err?.name === 'NotAllowedError') return 'Fingerprint or Face ID was cancelled or timed out. You can try again or use your password.';
  if (err?.name === 'InvalidStateError') return 'Fingerprint or Face ID is already set up on this device.';
  if (err?.name === 'SecurityError') return 'Fingerprint and Face ID only work on the PayWise website (https).';
  return err?.message || 'Fingerprint or Face ID did not work. Use your password.';
};

// Set up: the password first, then the device asks for the finger or face
export async function setUpBiometric(user, password) {
  const { options, challengeId } = await biometricRegisterOptions(password);
  let response;
  try {
    response = await startRegistration({ optionsJSON: options });
  } catch (err) {
    // the device already holds a PayWise passkey for this account: just use it again
    if (err?.name === 'InvalidStateError') {
      rememberDevice(user);
      return { already: true };
    }
    throw err;
  }
  const saved = await biometricRegister({ challengeId, response, label: deviceLabel() });
  rememberDevice(user, saved.credentialId);
  return saved;
}

// Proof for a payment, download or AutoPay: send it as { biometric: proof }
export async function biometricProof() {
  const { options, challengeId } = await biometricConfirmOptions();
  const response = await startAuthentication({ optionsJSON: options });
  return { challengeId, response };
}

// Log in: the device shows the PayWise accounts it holds and asks for the finger or face
export async function logInWithBiometric() {
  const { options, challengeId } = await biometricLoginOptions();
  const response = await startAuthentication({ optionsJSON: options });
  return biometricLogin({ challengeId, response });
}
