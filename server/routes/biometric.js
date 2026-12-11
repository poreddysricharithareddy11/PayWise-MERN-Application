// Fingerprint / Face ID: set up, remove, log in, and confirm payments or downloads
const express = require('express');
const router = express.Router();
const User = require('../models/User');
const auth = require('../middleware/auth');
const { passwordAttempts, lookups } = require('../middleware/limits');
const { issueToken } = require('../utils/token');
const bio = require('../services/biometric');

const publicUser = (user) => ({ userId: user.id, name: user.name, upiId: user.upiId, phone: user.phone, email: user.email || '' });

const handle = (res, err, fallback) => {
  if (err instanceof bio.BiometricError) return res.status(err.status).json({ msg: err.message, error: err.message });
  console.error(fallback, err.message);
  res.status(500).json({ msg: fallback, error: fallback });
};

const findMe = async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) res.status(404).json({ msg: 'User not found.' });
  return user;
};

// @route   GET /api/auth/biometric
// @desc    The devices this account has fingerprint / Face ID set up on
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    const user = await findMe(req, res);
    if (user) res.json(user.passkeys.map(bio.passkeyView));
  } catch (err) {
    handle(res, err, 'Could not load your fingerprint and Face ID devices.');
  }
});

// @route   POST /api/auth/biometric/register/options
// @desc    Start setting up fingerprint / Face ID on this device (needs the password)
// @access  Private
router.post('/register/options', auth, async (req, res) => {
  try {
    const user = await findMe(req, res);
    if (!user) return;
    if (!(await bio.confirmIdentity(req, res, user, 'Enter your password to set up fingerprint or Face ID.'))) return;
    res.json(await bio.registrationOptions(req, user));
  } catch (err) {
    handle(res, err, 'Could not start setting up fingerprint or Face ID.');
  }
});

// @route   POST /api/auth/biometric/register
// @desc    Finish setting up: save this device's public key
// @access  Private
router.post('/register', auth, async (req, res) => {
  try {
    const user = await findMe(req, res);
    if (!user) return;
    res.status(201).json(await bio.registerPasskey(req, user, req.body));
  } catch (err) {
    handle(res, err, 'Could not set up fingerprint or Face ID.');
  }
});

// @route   DELETE /api/auth/biometric/:id
// @desc    Stop using fingerprint / Face ID on one device
// @access  Private
router.delete('/:id', auth, async (req, res) => {
  try {
    const user = await User.findOneAndUpdate(
      { _id: req.user.id, 'passkeys._id': req.params.id },
      { $pull: { passkeys: { _id: req.params.id } } },
      { new: true }
    ).catch(() => null);
    if (!user) return res.status(404).json({ msg: 'That device was not found.' });
    res.json(user.passkeys.map(bio.passkeyView));
  } catch (err) {
    handle(res, err, 'Could not remove that device.');
  }
});

// @route   POST /api/auth/biometric/login/options
// @desc    A one-time challenge for logging in with fingerprint / Face ID
// @access  Public
router.post('/login/options', async (req, res) => {
  if (!lookups.allow(`bio-login:${req.ip}`, res)) return;
  try {
    res.json(await bio.authenticationOptions(req));
  } catch (err) {
    handle(res, err, 'Could not start fingerprint or Face ID login.');
  }
});

// @route   POST /api/auth/biometric/login
// @desc    Log in with a signed challenge from the device
// @access  Public
router.post('/login', async (req, res) => {
  const key = `bio-login:${req.ip}`;
  if (!passwordAttempts.allow(key, res)) return;
  try {
    const user = await bio.verifyAuthentication(req.body || {}, 'login');
    passwordAttempts.reset(key);
    res.json({ token: await issueToken(user), user: publicUser(user), msg: 'Login successful!' });
  } catch (err) {
    // 400, like a wrong password at login
    if (err instanceof bio.BiometricError) return res.status(400).json({ msg: err.message, error: err.message });
    handle(res, err, 'Could not log in with fingerprint or Face ID.');
  }
});

// @route   POST /api/auth/biometric/confirm/options
// @desc    A one-time challenge to confirm a payment, download or AutoPay with fingerprint / Face ID
// @access  Private
router.post('/confirm/options', auth, async (req, res) => {
  try {
    const user = await findMe(req, res);
    if (user) res.json(await bio.authenticationOptions(req, user));
  } catch (err) {
    handle(res, err, 'Could not start the fingerprint or Face ID check.');
  }
});

module.exports = router;
