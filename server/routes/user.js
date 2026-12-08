const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth'); // Ensure auth middleware is imported
const { passwordAttempts } = require('../middleware/limits');

// @route   POST /api/auth/register
// @desc    Register user
// @access  Public
router.post('/register', async (req, res) => {
  const { name, upiId, phone, password } = req.body;

  try {
    // Basic validation
    if (!name || !upiId || !phone || !password) {
      return res.status(400).json({ msg: 'Please enter all required fields for registration.' });
    }
    // Login tells UPI IDs and phone numbers apart by the '@'
    if (!String(upiId).includes('@') || String(phone).includes('@')) {
      return res.status(400).json({ msg: "UPI ID must contain '@' and the phone number must not." });
    }

    // Check if user already exists by UPI ID or Phone Number
    const existingUser = await User.findOne({ $or: [{ upiId }, { phone }] });

    if (existingUser) {
      if (existingUser.upiId === upiId) {
        return res.status(400).json({ msg: 'User with this UPI ID already exists.' });
      }
      if (existingUser.phone === phone) {
        return res.status(400).json({ msg: 'User with this Phone Number already exists.' });
      }
      return res.status(400).json({ msg: 'User with this UPI ID or Phone Number already exists.' });
    }

    // Create new user instance. Password will be hashed by the pre-save hook in User model.
    const user = new User({ name, upiId, phone, password, balance: 10000 });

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
        res.status(201).json({ msg: 'Registration successful!', token, user: { userId: user.id, name: user.name, upiId: user.upiId, phone: user.phone } });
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
          user: {
            userId: user.id,
            name: user.name,
            upiId: user.upiId,
            phone: user.phone,
          },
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
    const user = await User.findById(req.user.id).select('-password');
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
    res.json({ userId: user.id, name: user.name, upiId: user.upiId, phone: user.phone });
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

module.exports = router;