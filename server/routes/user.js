const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth'); // Ensure auth middleware is imported
const crypto = require('crypto');
const { passwordAttempts, resetRequests } = require('../middleware/limits');
const { sendMail } = require('../utils/mailer');
const { confirmIdentity } = require('../services/biometric');

const RESET_MINUTES = 30;

// A plain-looking address, lowercased; anything else gives ''
const normaliseEmail = (value) => {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
};

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// What the app is told about the signed-in user
const publicUser = (user) => ({
  userId: user.id,
  name: user.name,
  upiId: user.upiId,
  phone: user.phone,
  email: user.email || '',
});

// @route   POST /api/auth/register
// @desc    Register user
// @access  Public
router.post('/register', async (req, res) => {
  const { name, upiId, phone, password } = req.body;
  const email = normaliseEmail(req.body.email);

  try {
    // Basic validation
    if (!name || !upiId || !phone || !password || !req.body.email) {
      return res.status(400).json({ msg: 'Please enter all required fields for registration.' });
    }
    if (typeof name !== 'string' || typeof upiId !== 'string' || typeof phone !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ msg: 'Invalid registration details.' });
    }
    // Login tells UPI IDs and phone numbers apart by the '@'
    if (!String(upiId).includes('@') || String(phone).includes('@')) {
      return res.status(400).json({ msg: "UPI ID must contain '@' and the phone number must not." });
    }
    if (!email) {
      return res.status(400).json({ msg: 'Enter a valid email address. Password reset links are sent there.' });
    }

    // Check if user already exists by UPI ID, Phone Number or email
    const existingUser = await User.findOne({ $or: [{ upiId }, { phone }, { email }] });

    if (existingUser) {
      if (existingUser.email === email) {
        return res.status(400).json({ msg: 'An account with this email already exists.' });
      }
      if (existingUser.upiId === upiId) {
        return res.status(400).json({ msg: 'User with this UPI ID already exists.' });
      }
      if (existingUser.phone === phone) {
        return res.status(400).json({ msg: 'User with this Phone Number already exists.' });
      }
      return res.status(400).json({ msg: 'User with this UPI ID or Phone Number already exists.' });
    }

    // Create new user instance. Password will be hashed by the pre-save hook in User model.
    const user = new User({ name, upiId, phone, email, password, balance: 10000 });

    await user.save();

    // Generate JWT (optional, can be done on separate login)
    const payload = {
      user: {
        id: user.id,
      },
    };

    jwt.sign(
      payload,
      process.env.JWT_SECRET,
      { expiresIn: '1h' },
      (err, token) => {
        if (err) throw err;
        res.status(201).json({ msg: 'Registration successful!', token, user: publicUser(user) });
      }
    );
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server error during registration.');
  }
});

// @route   POST /api/auth/login
// @desc    Authenticate user & get token
// @access  Public
router.post('/login', async (req, res) => {
  const { identifier, password } = req.body; // Can be UPI ID or Phone Number

  try {
    // Input validation: Ensure identifier and password are provided
    if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier || !password) {
      return res.status(400).json({ msg: 'Please enter both UPI ID/Phone Number and password.' });
    }

    const attemptKey = `login:${req.ip}:${identifier}`;
    if (!passwordAttempts.allow(attemptKey, res)) return;

    // Find user by UPI ID or Phone Number
    let user;
    // Check if identifier looks like a UPI ID (contains '@')
    if (identifier.includes('@')) {
      user = await User.findOne({ upiId: identifier });
    } else {
      user = await User.findOne({ phone: identifier });
    }

    if (!user) {
      return res.status(400).json({ msg: 'Invalid credentials. User not found.' });
    }

    // Check password using the method defined in the User model
    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(400).json({ msg: 'Invalid credentials. Incorrect password.' });
    }
    passwordAttempts.reset(attemptKey);

    // Generate JWT
    const payload = {
      user: {
        id: user.id,
        name: user.name,
        upiId: user.upiId,
        phone: user.phone,
      },
    };

    jwt.sign(
      payload,
      process.env.JWT_SECRET,
      { expiresIn: '1h' },
      (err, token) => {
        if (err) throw err;
        res.json({
          token,
          user: publicUser(user),
          msg: 'Login successful!',
        });
      }
    );
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server error during login.');
  }
});

// @route   GET /api/auth
// @desc    Get logged in user details (useful for re-authenticating on page refresh)
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    // Select user data but exclude the password
    const user = await User.findById(req.user.id).select('-password -resetTokenHash -resetTokenExpires -passkeys');
    res.json(user);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// @route   PUT /api/auth/profile
// @desc    Change your display name
// @access  Private
router.put('/profile', auth, async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 50) {
    return res.status(400).json({ msg: 'Name must be 1 to 50 characters.' });
  }
  try {
    const user = await User.findByIdAndUpdate(req.user.id, { name }, { new: true });
    if (!user) return res.status(404).json({ msg: 'User not found.' });
    res.json(publicUser(user));
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ msg: 'Could not update your profile.' });
  }
});

// @route   PUT /api/auth/password
// @desc    Change your password (any new password the user chooses is accepted)
// @access  Private
router.put('/password', auth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
    return res.status(400).json({ msg: 'Enter your current and new password.' });
  }
  try {
    if (!passwordAttempts.allow(`user:${req.user.id}`, res)) return;
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ msg: 'User not found.' });
    // 403, not 401: the session is fine, so the app must not log the user out
    if (!(await user.matchPassword(currentPassword))) {
      return res.status(403).json({ msg: 'Current password is incorrect.' });
    }
    passwordAttempts.reset(`user:${req.user.id}`);
    user.password = newPassword; // hashed by the model's pre-save hook
    await user.save();
    res.json({ msg: 'Password changed.' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ msg: 'Could not change your password.' });
  }
});

// @route   POST /api/auth/verify-password
// @desc    Confirm the signed-in user (password, fingerprint or Face ID) before a sensitive action, such as downloading statements
// @access  Private
router.post('/verify-password', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ msg: 'User not found.' });
    // the password, or fingerprint / Face ID if the user set it up
    if (!(await confirmIdentity(req, res, user, 'Enter your password.'))) return;
    res.json({ ok: true });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ msg: 'Could not check your password.' });
  }
});

// @route   PUT /api/auth/email
// @desc    Add or change the email that password reset links go to (needs the current password)
// @access  Private
router.put('/email', auth, async (req, res) => {
  const email = normaliseEmail(req.body.email);
  const { password } = req.body;
  if (!email) return res.status(400).json({ msg: 'Enter a valid email address.' });
  if (typeof password !== 'string' || !password) return res.status(400).json({ msg: 'Enter your password to change your email.' });
  try {
    if (!passwordAttempts.allow(`user:${req.user.id}`, res)) return;
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ msg: 'User not found.' });
    if (!(await user.matchPassword(password))) return res.status(403).json({ msg: 'Password is incorrect.' });
    passwordAttempts.reset(`user:${req.user.id}`);
    if (await User.exists({ email, _id: { $ne: user._id } })) {
      return res.status(400).json({ msg: 'Another account already uses this email.' });
    }
    user.email = email;
    await user.save();
    res.json(publicUser(user));
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ msg: 'Another account already uses this email.' });
    console.error(err.message);
    res.status(500).json({ msg: 'Could not update your email.' });
  }
});

// @route   POST /api/auth/forgot-password
// @desc    Email a one-time password reset link to the account's registered email
// @access  Public
router.post('/forgot-password', async (req, res) => {
  const identifier = typeof req.body.identifier === 'string' ? req.body.identifier.trim() : '';
  if (!identifier || identifier.length > 254) {
    return res.status(400).json({ msg: 'Enter your email, UPI ID or phone number.' });
  }
  if (!resetRequests.allow(`reset:${req.ip}`, res)) return;
  if (!resetRequests.allow(`reset:${identifier.toLowerCase()}`, res)) return;

  // The same answer whether or not the account exists, so this cannot be used to find out who has one
  const answer = { msg: 'If an account with an email matches, a reset link has been sent to that email. It works for 30 minutes.' };
  try {
    const user = identifier.includes('@')
      ? (await User.findOne({ email: identifier.toLowerCase() })) || (await User.findOne({ upiId: identifier }))
      : await User.findOne({ phone: identifier });
    if (!user || !user.email) return res.json(answer);

    const token = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = hashToken(token);
    user.resetTokenExpires = new Date(Date.now() + RESET_MINUTES * 60 * 1000);
    await user.save();

    const appUrl = (process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
    // In the #fragment, so the token is not sent to the website's server or kept in its logs
    const link = `${appUrl}/#reset=${token}`;
    res.json(answer);

    sendMail({
      to: user.email,
      subject: 'Reset your PayWise password',
      text: `Hi ${user.name},\n\nSomeone asked to reset the password for your PayWise account (${user.upiId}).\n\nSet a new password here (the link works once, for ${RESET_MINUTES} minutes):\n${link}\n\nIf this wasn't you, ignore this email. Your password stays the same.\n\nPayWise`,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#222">
  <h2 style="color:#5f259f">PayWise</h2>
  <p>Hi ${escapeHtml(user.name)},</p>
  <p>Someone asked to reset the password for your PayWise account (<b>${escapeHtml(user.upiId)}</b>).</p>
  <p><a href="${link}" style="display:inline-block;background:#5f259f;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Set a new password</a></p>
  <p style="color:#666;font-size:13px">The link works once, for ${RESET_MINUTES} minutes. If the button doesn't work, copy this into your browser:<br>${link}</p>
  <p style="color:#666;font-size:13px">If this wasn't you, ignore this email. Your password stays the same.</p>
</div>`,
    }).catch((err) => console.error('Password reset email failed:', err.message));
  } catch (err) {
    console.error(err.message);
    if (!res.headersSent) res.status(500).json({ msg: 'Could not send the reset link. Please try again.' });
  }
});

// @route   POST /api/auth/reset-password
// @desc    Set a new password using the token from the emailed link
// @access  Public
router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({ msg: 'This reset link is not valid. Ask for a new one.' });
  }
  if (typeof password !== 'string' || !password) {
    return res.status(400).json({ msg: 'Enter a new password.' });
  }
  try {
    // Clearing the token in the same step makes the link work only once
    const user = await User.findOneAndUpdate(
      { resetTokenHash: hashToken(token), resetTokenExpires: { $gt: new Date() } },
      { $unset: { resetTokenHash: 1, resetTokenExpires: 1 } }
    );
    if (!user) return res.status(400).json({ msg: 'This reset link has expired or was already used. Ask for a new one.' });
    user.password = password; // hashed by the model's pre-save hook
    user.resetTokenHash = undefined;
    user.resetTokenExpires = undefined;
    // Someone who got in with the old password may have added their own device, so start again
    const hadDevices = user.passkeys.length > 0;
    user.passkeys = [];
    await user.save();
    passwordAttempts.reset(`user:${user.id}`);
    res.json({
      msg: `Password changed. You can log in with your new password.${hadDevices ? ' Fingerprint and Face ID were turned off for your safety: set them up again in Profile.' : ''}`,
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ msg: 'Could not change your password. Please try again.' });
  }
});

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = router;