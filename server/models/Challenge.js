const mongoose = require('mongoose');

// One-time WebAuthn (fingerprint / Face ID) challenges. Each is used at most once: it is deleted when checked,
// and MongoDB removes unused ones after they expire.
const challengeSchema = new mongoose.Schema({
  challenge: { type: String, required: true },
  purpose: { type: String, enum: ['register', 'login', 'confirm'], required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // not known yet when logging in
  origin: { type: String, required: true },
  rpID: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

module.exports = mongoose.model('Challenge', challengeSchema);
