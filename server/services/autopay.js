// AutoPay: pays a user's monthly reminders on their due day, once the user has authorised it with their password.
//
// Runs when the server starts, every 15 minutes while it is awake, and for a user whenever their app loads
// reminders (so on a host that sleeps when idle, such as Render's free plan, a payment that was due while it
// slept is made as soon as anyone opens the app).
//
// Safety:
// - each month's payment has a fixed request id, so however many times this runs it can only pay once a month
// - if the user already paid that person in that category this month, the month is skipped, not paid again
// - a payment refused for lack of money is retried later the same month, at most every 10 minutes
// - a month that passed entirely while the server was down is not paid afterwards
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { TransferError, findByIdentifier, transfer } = require('./transfer');

const TIME_ZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';
const RETRY_MINUTES = 10;
const EVERY_MINUTES = 15;

// The month ('YYYY-MM') and day of the month in the app's time zone
const currentPeriod = (now = new Date()) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  return { period: `${parts.year}-${parts.month}`, day: Number(parts.day) };
};

const nextPeriod = (period) => {
  const [y, m] = period.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

// The first month AutoPay may pay when it is turned on now: this month if the due day has not passed yet
const firstPeriod = (day, now = new Date()) => {
  const today = currentPeriod(now);
  return today.day <= day ? today.period : nextPeriod(today.period);
};

const requestIdFor = (reminder, period) => `autopay:${reminder._id}:${period}`;

async function alreadyPaidByHand(userId, reminder, period, now) {
  const payee = await findByIdentifier(reminder.upiId).select('_id');
  if (!payee) return false;
  const recent = await Transaction.find({
    senderId: userId,
    receiverId: payee._id,
    timestamp: { $gte: new Date(now.getTime() - 32 * 24 * 60 * 60 * 1000) },
    requestId: { $ne: requestIdFor(reminder, period) },
  }).select('category timestamp');
  return recent.some(
    (t) => currentPeriod(t.timestamp).period === period && (t.category || 'Other').toLowerCase() === reminder.category.toLowerCase()
  );
}

const record = (userId, reminderId, fields) =>
  User.updateOne(
    { _id: userId, 'reminders._id': reminderId },
    { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`reminders.$.${k}`, v])) }
  );

async function payOne(userId, reminder, period, now) {
  if (await alreadyPaidByHand(userId, reminder, period, now)) {
    await record(userId, reminder._id, { autopayPaidPeriod: period, autopayStatus: 'skipped', autopayNote: 'You already paid this month.', autopayAt: now });
    return 'skipped';
  }
  try {
    await transfer({
      senderId: userId,
      receiverIdentifier: reminder.upiId,
      amount: reminder.amount,
      category: reminder.category,
      requestId: requestIdFor(reminder, period),
      via: 'autopay',
    });
  } catch (err) {
    // Another run made this exact payment at the same moment: it is paid
    if (err.code === 11000 || /E11000/.test(err.message)) {
      await record(userId, reminder._id, { autopayPaidPeriod: period, autopayStatus: 'paid', autopayNote: '', autopayAt: now });
      return 'paid';
    }
    const note = err instanceof TransferError ? err.message : 'Payment could not be made. It will be tried again.';
    if (!(err instanceof TransferError)) console.error('AutoPay error:', err.message);
    await record(userId, reminder._id, { autopayStatus: 'failed', autopayNote: note, autopayAt: now });
    return 'failed';
  }
  await record(userId, reminder._id, { autopayPaidPeriod: period, autopayStatus: 'paid', autopayNote: '', autopayAt: now });
  return 'paid';
}

const running = new Map(); // one run at a time per user (or for everyone), within this server

async function runAutopayNow({ userId, now }) {
  const { period, day } = currentPeriod(now);
  const filter = { reminders: { $elemMatch: { autopay: true, day: { $lte: day }, autopayPaidPeriod: { $ne: period } } } };
  if (userId) filter._id = userId;
  const users = await User.find(filter).select('reminders');
  const results = [];
  for (const user of users) {
    for (const reminder of user.reminders) {
      if (!reminder.autopay || reminder.day > day || reminder.autopayPaidPeriod === period) continue;
      if (reminder.autopayFrom && reminder.autopayFrom > period) continue;
      const lastTry = reminder.autopayAt ? now - reminder.autopayAt : Infinity;
      if (reminder.autopayStatus === 'failed' && lastTry < RETRY_MINUTES * 60 * 1000) continue;
      results.push(await payOne(user._id, reminder, period, now));
    }
  }
  return results;
}

function runAutopay({ userId, now = new Date() } = {}) {
  const key = userId ? String(userId) : '*';
  if (!running.has(key)) {
    running.set(key, runAutopayNow({ userId, now }).finally(() => running.delete(key)));
  }
  return running.get(key);
}

function startAutopayScheduler() {
  const tick = () =>
    runAutopay()
      .then((results) => results.length && console.log(`AutoPay: ${results.join(', ')}`))
      .catch((err) => console.error('AutoPay run failed:', err.message));
  tick();
  setInterval(tick, EVERY_MINUTES * 60 * 1000).unref();
}

module.exports = { runAutopay, startAutopayScheduler, currentPeriod, firstPeriod };
