const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const formatMoney = (amount) => rupees.format(Number(amount) || 0);

export const PREDEFINED = ['Shopping', 'Groceries', 'Food', 'Rent', 'Other'];
export const sortCategories = (categories) =>
  [...categories].sort((a, b) => {
    const ai = PREDEFINED.indexOf(a.name);
    const bi = PREDEFINED.indexOf(b.name);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

// 'over' past the limit, 'near' from 80% of it, otherwise ''
export const limitState = (spent, limit) => {
  if (!(limit > 0)) return '';
  if (spent > limit) return 'over';
  return spent >= limit * 0.8 ? 'near' : '';
};

// Limits are monthly: swap each category's all-time total for what was sent this calendar month
export const withMonthlySpent = (categories, transactions, userId, now = new Date()) => {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const totals = new Map();
  transactions.forEach((txn) => {
    if (txn.senderId?._id !== userId || new Date(txn.timestamp) < start) return;
    const key = txn.category.toLowerCase();
    totals.set(key, (totals.get(key) || 0) + Math.round(txn.amount * 100));
  });
  return categories.map((c) => ({ ...c, spent: (totals.get(c.name.toLowerCase()) || 0) / 100 }));
};

export const errorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  const body = error?.response?.data;
  if (body) return (typeof body === 'string' ? body : body.error || body.msg) || fallback;
  if (error?.request) return 'Cannot reach the PayWise server. Check your connection and try again.';
  return fallback;
};

export const initials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?';

// Returns a message when the amount can't be sent, or '' when it can
export const amountProblem = (value, balance) => {
  if (value === '') return 'Enter an amount.';
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return 'Use numbers with at most 2 decimal places.';
  if (Number(value) <= 0) return 'Amount must be more than zero.';
  if (Number(value) > balance) return `You only have ${formatMoney(balance)}.`;
  return '';
};

// The other party in a transaction, from the current user's point of view
export const describeTransaction = (txn, userId) => {
  const sent = txn.senderId?._id === userId;
  const other = (sent ? txn.receiverId : txn.senderId) || {};
  return { sent, name: other.name || 'Deleted account', upiId: other.upiId || '' };
};

export const dayLabel = (timestamp) => {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
};

export const toCsv = (transactions, userId) => {
  // Quote every cell, and neutralise values a spreadsheet would run as a formula
  const cell = (value) => {
    const text = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = transactions.map((txn) => {
    const { sent, name, upiId } = describeTransaction(txn, userId);
    return [new Date(txn.timestamp).toISOString(), sent ? 'Sent' : 'Received', name, upiId, txn.category, txn.amount.toFixed(2), txn._id];
  });
  return [['Date', 'Type', 'Name', 'UPI ID', 'Category', 'Amount', 'Reference'], ...rows]
    .map((row) => row.map(cell).join(','))
    .join('\r\n');
};

export const newRequestId = () =>
  window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

// People you've paid, most recent first
export const recentPayees = (transactions, userId, limit = 5) => {
  const seen = new Map();
  transactions.forEach((txn) => {
    const { sent, name, upiId } = describeTransaction(txn, userId);
    if (sent && upiId && !seen.has(upiId)) seen.set(upiId, { name, upiId });
  });
  return [...seen.values()].slice(0, limit);
};

// The id of a payment whose outcome is still unknown is kept, so retrying it can't charge twice
const pendingKey = (userId) => `pendingPayment:${userId}`;

export const requestIdFor = (userId, details) => {
  const fingerprint = JSON.stringify(details);
  try {
    const saved = JSON.parse(sessionStorage.getItem(pendingKey(userId)));
    if (saved?.fingerprint === fingerprint) return saved.id;
  } catch {
    /* ignore a corrupt entry */
  }
  const id = newRequestId();
  sessionStorage.setItem(pendingKey(userId), JSON.stringify({ fingerprint, id }));
  return id;
};

export const clearRequestId = (userId) => sessionStorage.removeItem(pendingKey(userId));
