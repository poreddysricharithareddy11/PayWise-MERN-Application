const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// Define default categories that every new user will have
const defaultUserCategories = [
  { name: 'Shopping', spent: 0, received: 0, type: 'predefined', limit: 0 },
  { name: 'Groceries', spent: 0, received: 0, type: 'predefined', limit: 0 },
  { name: 'Food', spent: 0, received: 0, type: 'predefined', limit: 0 },
  { name: 'Rent', spent: 0, received: 0, type: 'predefined', limit: 0 },
  { name: 'Other', spent: 0, received: 0, type: 'predefined', limit: 0 },
];

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phone: { type: String, unique: true, required: true },
  upiId: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  // Where password reset links are sent. Optional for accounts created before email was asked for.
  email: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  // SHA-256 of the current password reset token (the token itself is only in the emailed link)
  resetTokenHash: { type: String },
  resetTokenExpires: { type: Date },
  // Fingerprint / Face ID sign-ins (WebAuthn passkeys), one per device the user set it up on.
  // Only the public key is kept: the fingerprint or face never leaves the device.
  passkeys: [
    {
      credentialId: { type: String, required: true, index: true }, // base64url
      publicKey: { type: String, required: true }, // base64url COSE key
      counter: { type: Number, default: 0 },
      transports: [String],
      rpID: { type: String, required: true }, // the website it works on
      label: { type: String, default: 'This device' },
      createdAt: { type: Date, default: Date.now },
      lastUsedAt: { type: Date },
    },
  ],
  balance: { type: Number, default: 0 },
  // Each user will have their own array of categories
  categories: [
    {
      name: { type: String, required: true },
      spent: { type: Number, default: 0 }, // Amount spent in this category
      received: { type: Number, default: 0 }, // Amount received in this category
      type: { type: String, enum: ['predefined', 'custom'], default: 'custom' }, // 'predefined' or 'custom'
      limit: { type: Number, default: 0 }, // Spending limit for this category (0 means no limit)
    },
  ],
  // Payments the user wants to be reminded about each month. Without AutoPay the app offers a one-tap
  // payment the user confirms; with AutoPay (authorised once with the password) the server pays on the day.
  reminders: [
    {
      upiId: { type: String, required: true },
      amount: { type: Number, required: true },
      category: { type: String, default: 'Other' },
      day: { type: Number, required: true, min: 1, max: 28 }, // day of the month
      autopay: { type: Boolean, default: false },
      autopayFrom: { type: String }, // first month ('YYYY-MM') AutoPay may pay, so turning it on never pays a past due day
      autopayPaidPeriod: { type: String }, // last month AutoPay has dealt with (paid or skipped)
      autopayStatus: { type: String, enum: ['paid', 'skipped', 'failed'] },
      autopayNote: { type: String }, // why it failed or was skipped
      autopayAt: { type: Date }, // last attempt
    },
  ],
});

// Pre-save hook to hash password before saving user and initialize categories
userSchema.pre('save', async function (next) {
  // Only hash the password if it has been modified (or is new)
  if (this.isModified('password')) {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
  }

  // Initialize default categories only if it's a new user and categories array is empty
  // This ensures predefined categories are added only once when the user is created
  if (this.isNew && this.categories.length === 0) {
    this.categories = [...defaultUserCategories];
  }

  next();
});

// Method to compare entered password with hashed password in DB
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);