// Fingerprint / Face ID with WebAuthn passkeys.
// The phone or computer checks the finger or face itself and signs a one-time challenge with a key that
// never leaves the device. The server keeps only the public key and checks the signature.
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
const User = require('../models/User');
const Challenge = require('../models/Challenge');
const { isAllowedOrigin } = require('../utils/origins');
const { passwordAttempts } = require('../middleware/limits');

const CHALLENGE_MINUTES = 5;
const MAX_PASSKEYS = 10;

class BiometricError extends Error {
  constructor(message, status = 403) {
    super(message);
    this.status = status;
  }
}

const b64url = {
  from: (bytes) => Buffer.from(bytes).toString('base64url'),
  to: (text) => new Uint8Array(Buffer.from(text, 'base64url')),
};

// WebAuthn is tied to the website's domain, so it is taken from the page that is calling, if it is ours
function relyingParty(req) {
  const origin = req.get('origin');
  if (!isAllowedOrigin(origin)) throw new BiometricError('Fingerprint and Face ID only work on the PayWise website.', 400);
  return { origin, rpID: new URL(origin).hostname };
}

async function saveChallenge(challenge, purpose, { origin, rpID }, userId) {
  const saved = await Challenge.create({
    challenge, purpose, origin, rpID, userId,
    expiresAt: new Date(Date.now() + CHALLENGE_MINUTES * 60 * 1000),
  });
  return saved.id;
}

// Each challenge can be used once, by the same website, before it expires
async function takeChallenge(challengeId, purpose, userId) {
  if (typeof challengeId !== 'string' || !/^[a-f0-9]{24}$/.test(challengeId)) {
    throw new BiometricError('Fingerprint or Face ID check expired. Please try again.');
  }
  const found = await Challenge.findOneAndDelete({
    _id: challengeId, purpose, expiresAt: { $gt: new Date() }, ...(userId && { userId }),
  });
  if (!found) throw new BiometricError('Fingerprint or Face ID check expired. Please try again.');
  return found;
}

const passkeysFor = (user, rpID) => user.passkeys.filter((p) => p.rpID === rpID);

const passkeyView = (p) => ({ id: p._id, credentialId: p.credentialId, label: p.label, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt });

// Step 1 of setting up: what the device needs to create a passkey for this user
async function registrationOptions(req, user) {
  const rp = relyingParty(req);
  if (user.passkeys.length >= MAX_PASSKEYS) throw new BiometricError(`You can set up fingerprint or Face ID on at most ${MAX_PASSKEYS} devices. Remove one first.`, 400);
  const options = await generateRegistrationOptions({
    rpName: 'PayWise',
    rpID: rp.rpID,
    userID: new Uint8Array(Buffer.from(user.id, 'hex')),
    userName: user.upiId,
    userDisplayName: user.name,
    attestationType: 'none',
    // the device's own fingerprint or face sensor, saved on the device so login needs no username
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
    excludeCredentials: passkeysFor(user, rp.rpID).map((p) => ({ id: p.credentialId, transports: p.transports })),
  });
  const challengeId = await saveChallenge(options.challenge, 'register', rp, user._id);
  return { options, challengeId };
}

// Step 2 of setting up: check what the device made and keep its public key
async function registerPasskey(req, user, { challengeId, response, label }) {
  const saved = await takeChallenge(challengeId, 'register', user._id);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: saved.challenge,
      expectedOrigin: saved.origin,
      expectedRPID: saved.rpID,
      requireUserVerification: true,
    });
  } catch (err) {
    throw new BiometricError('Could not set up fingerprint or Face ID on this device.', 400);
  }
  if (!verification.verified) throw new BiometricError('Could not set up fingerprint or Face ID on this device.', 400);
  const { credential } = verification.registrationInfo;
  const passkey = {
    credentialId: credential.id,
    publicKey: b64url.from(credential.publicKey),
    counter: credential.counter,
    transports: credential.transports || [],
    rpID: saved.rpID,
    label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 40) : 'This device',
  };
  // a credential belongs to one account only, so login can never be steered to another account
  if (await User.exists({ 'passkeys.credentialId': passkey.credentialId })) {
    throw new BiometricError('This device is already set up, or you have reached the limit.', 400);
  }
  const updated = await User.findOneAndUpdate(
    { _id: user._id, 'passkeys.credentialId': { $ne: passkey.credentialId }, [`passkeys.${MAX_PASSKEYS - 1}`]: { $exists: false } },
    { $push: { passkeys: passkey } },
    { new: true }
  );
  if (!updated) throw new BiometricError('This device is already set up, or you have reached the limit.', 400);
  return passkeyView(updated.passkeys[updated.passkeys.length - 1]);
}

// A one-time challenge to sign. For login any passkey saved on the device may answer;
// for confirming a payment or download only the signed-in user's passkeys may.
async function authenticationOptions(req, user) {
  const rp = relyingParty(req);
  let allowCredentials;
  if (user) {
    const mine = passkeysFor(user, rp.rpID);
    if (!mine.length) throw new BiometricError('Fingerprint or Face ID is not set up for your account. Use your password.', 400);
    allowCredentials = mine.map((p) => ({ id: p.credentialId, transports: p.transports }));
  }
  const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: 'required', allowCredentials });
  const challengeId = await saveChallenge(options.challenge, user ? 'confirm' : 'login', rp, user?._id);
  return { options, challengeId };
}

// Check a signed challenge. Returns the user whose fingerprint or face was used.
async function verifyAuthentication({ challengeId, response }, purpose, expectedUser) {
  const saved = await takeChallenge(challengeId, purpose, expectedUser?._id);
  const credentialId = response && typeof response.id === 'string' ? response.id : '';
  const user = credentialId && await User.findOne({ 'passkeys.credentialId': credentialId });
  const passkey = user && user.passkeys.find((p) => p.credentialId === credentialId && p.rpID === saved.rpID);
  if (!passkey || (expectedUser && !user._id.equals(expectedUser._id))) {
    throw new BiometricError('This fingerprint or Face ID is not set up for PayWise. Use your password.');
  }
  // the device says which account the passkey was made for: it must be this one
  const userHandle = response.response?.userHandle;
  if (userHandle && Buffer.from(userHandle, 'base64url').toString('hex') !== user.id) {
    throw new BiometricError('Fingerprint or Face ID check failed. Use your password.');
  }
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: saved.challenge,
      expectedOrigin: saved.origin,
      expectedRPID: saved.rpID,
      requireUserVerification: true,
      credential: { id: passkey.credentialId, publicKey: b64url.to(passkey.publicKey), counter: passkey.counter, transports: passkey.transports },
    });
  } catch (err) {
    verification = { verified: false };
  }
  if (!verification.verified) throw new BiometricError('Fingerprint or Face ID check failed. Use your password.');
  await User.updateOne(
    { _id: user._id, 'passkeys._id': passkey._id },
    { $set: { 'passkeys.$.counter': verification.authenticationInfo.newCounter, 'passkeys.$.lastUsedAt': new Date() } }
  );
  return user;
}

// For sensitive actions (paying, downloads, AutoPay): accept the password or the user's fingerprint / Face ID.
// Sends the error response itself and returns false when the user is not confirmed.
async function confirmIdentity(req, res, user, missingMessage = 'Enter your password.') {
  const { password, biometric } = req.body;
  const key = `user:${user.id}`;
  const fail = (status, message) => {
    res.status(status).json({ error: message, msg: message });
    return false;
  };
  if (biometric && typeof biometric === 'object') {
    if (!passwordAttempts.allow(key, res)) return false;
    try {
      await verifyAuthentication(biometric, 'confirm', user);
    } catch (err) {
      if (err instanceof BiometricError) return fail(err.status, err.message);
      throw err;
    }
    passwordAttempts.reset(key);
    return true;
  }
  if (typeof password !== 'string' || !password) return fail(400, missingMessage);
  if (!passwordAttempts.allow(key, res)) return false;
  // 403, not 401: the session is fine, so the app must not log the user out
  if (!(await user.matchPassword(password))) return fail(403, 'Incorrect password');
  passwordAttempts.reset(key);
  return true;
}

module.exports = {
  BiometricError,
  registrationOptions,
  registerPasskey,
  authenticationOptions,
  verifyAuthentication,
  confirmIdentity,
  passkeyView,
  relyingParty,
};
