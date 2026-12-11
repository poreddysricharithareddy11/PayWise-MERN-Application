// Things the app works out for you, from your own transactions, so you don't have to:
// which reminders are due, which payments look recurring, what is worth a warning, and what you usually pay each person.
import { describeTransaction, formatMoney } from './utils';

const monthStart = (d, offset = 0) => new Date(d.getFullYear(), d.getMonth() + offset, 1);
const daysIn = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const cents = (n) => Math.round(n * 100);
const round2 = (n) => Math.round(n * 100) / 100;
const shortDate = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const sentBy = (transactions, userId) => transactions.filter((t) => describeTransaction(t, userId).sent);
const payeeOf = (t, userId) => describeTransaction(t, userId);
export const ordinal = (n) => {
  const suffix = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (suffix[(v - 20) % 10] || suffix[v] || suffix[0]);
};
const median = (numbers) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// ---------- reminders ----------

// An id made by MongoDB starts with the time it was created
const createdAt = (reminder) => {
  const seconds = parseInt(String(reminder._id).slice(0, 8), 16);
  return Number.isFinite(seconds) && String(reminder._id).length === 24 ? new Date(seconds * 1000) : null;
};

const ORDER = { overdue: 0, today: 1, soon: 2, auto: 3, later: 4, paid: 5 };
const periodOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// 'paid' once you've paid that person this month; otherwise how close the due day is
export const reminderStatus = (reminder, transactions, userId, now = new Date()) => {
  const start = monthStart(now);
  const sameCategory = (t) => (t.category || 'Other').toLowerCase() === (reminder.category || 'Other').toLowerCase();
  const paid = sentBy(transactions, userId).some((t) => payeeOf(t, userId).upiId === reminder.upiId && sameCategory(t) && new Date(t.timestamp) >= start);
  const today = now.getDate();
  const period = periodOf(now);
  const nextDue = shortDate(new Date(now.getFullYear(), now.getMonth() + (today > reminder.day ? 1 : 0), reminder.day));

  if (reminder.autopay) {
    if (paid || reminder.autopayPaidPeriod === period) {
      return { state: 'paid', when: reminder.autopayStatus === 'skipped' && !paid ? 'Skipped: already paid' : reminder.autopayStatus === 'paid' && reminder.autopayPaidPeriod === period ? 'Paid by AutoPay' : 'Paid this month' };
    }
    if (reminder.autopayFrom && reminder.autopayFrom > period) {
      return { state: 'auto', when: `AutoPay from ${shortDate(new Date(now.getFullYear(), now.getMonth() + 1, reminder.day))}` };
    }
    if (reminder.autopayStatus === 'failed' && today >= reminder.day) {
      return { state: 'overdue', when: `AutoPay failed: ${reminder.autopayNote || 'will try again'}`, failed: true };
    }
    return { state: 'auto', when: today >= reminder.day ? 'AutoPay paying today' : `AutoPay on ${nextDue}` };
  }

  const created = createdAt(reminder);
  // a reminder made after this month's due day starts next month, rather than being late on day one
  const startsNextMonth = created && created >= start && created.getDate() > reminder.day;
  let state = 'later';
  if (paid) state = 'paid';
  else if (startsNextMonth) state = 'later';
  else if (today > reminder.day) state = 'overdue';
  else if (today === reminder.day) state = 'today';
  else if (reminder.day - today <= 3) state = 'soon';
  const when = state === 'overdue' ? `${today - reminder.day} day${today - reminder.day === 1 ? '' : 's'} late`
    : state === 'today' ? 'Due today'
    : state === 'soon' ? `Due in ${reminder.day - today} day${reminder.day - today === 1 ? '' : 's'}`
    : state === 'paid' ? 'Paid this month'
    : startsNextMonth ? `Starts ${shortDate(new Date(now.getFullYear(), now.getMonth() + 1, reminder.day))}`
    : `Due on the ${ordinal(reminder.day)}`;
  return { state, when };
};

export const reminderList = (reminders, transactions, userId, now = new Date()) =>
  reminders
    .map((reminder) => ({ ...reminder, ...reminderStatus(reminder, transactions, userId, now) }))
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.day - b.day);

export const dueReminders = (list) => list.filter((r) => ['overdue', 'today', 'soon'].includes(r.state));

// ---------- what you usually pay each person ----------

export const payeeHabits = (transactions, userId, upiId) => {
  const mine = sentBy(transactions, userId)
    .filter((t) => payeeOf(t, userId).upiId === upiId)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  if (!mine.length) return null;
  const counts = new Map();
  mine.forEach((t) => counts.set(t.category, (counts.get(t.category) || 0) + 1));
  const top = Math.max(...counts.values());
  const category = mine.find((t) => counts.get(t.category) === top).category; // most often, newest among ties
  const amounts = [];
  mine.forEach((t) => { if (!amounts.includes(t.amount) && amounts.length < 3) amounts.push(t.amount); });
  return { category, amounts, payments: mine.length };
};

// the same payment made a moment ago, which is usually an accident
export const recentDuplicate = (transactions, userId, upiId, amount, now = new Date(), minutes = 10) =>
  sentBy(transactions, userId).find((t) => {
    const age = now - new Date(t.timestamp);
    return payeeOf(t, userId).upiId === upiId && cents(t.amount) === cents(amount) && age >= 0 && age <= minutes * 60000;
  }) || null;

// ---------- payments that repeat ----------

// Same person, about the same amount, around the same day, in at least 3 different months
export const detectRecurring = (transactions, userId, reminders = []) => {
  const byPayee = new Map();
  sentBy(transactions, userId).forEach((t) => {
    const { upiId, name } = payeeOf(t, userId);
    if (!upiId) return;
    const list = byPayee.get(upiId) || { name, items: [] };
    list.items.push(t);
    byPayee.set(upiId, list);
  });
  const found = [];
  byPayee.forEach(({ name, items }, upiId) => {
    if (reminders.some((r) => r.upiId === upiId)) return;
    const months = new Map(); // one payment per month: the latest
    items.forEach((t) => {
      const d = new Date(t.timestamp);
      const key = d.getFullYear() * 12 + d.getMonth();
      if (!months.has(key) || new Date(months.get(key).timestamp) < d) months.set(key, t);
    });
    if (months.size < 3) return;
    const monthly = [...months.values()];
    const amount = median(monthly.map((t) => t.amount));
    const days = monthly.map((t) => new Date(t.timestamp).getDate());
    const similar = monthly.every((t) => Math.abs(t.amount - amount) <= amount * 0.02);
    if (!similar || Math.max(...days) - Math.min(...days) > 5) return;
    const counts = new Map();
    monthly.forEach((t) => counts.set(t.category, (counts.get(t.category) || 0) + 1));
    const category = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    found.push({ upiId, name, amount: round2(amount), category, day: Math.min(28, Math.round(median(days))), months: months.size });
  });
  return found.sort((a, b) => b.amount - a.amount);
};

// ---------- warnings and suggestions ----------

// `categories` carry this month's spending (see withMonthlySpent)
export const buildInsights = (transactions, userId, categories, reminders = [], now = new Date()) => {
  const out = [];
  const money = formatMoney;
  const day = now.getDate();
  const days = daysIn(now);
  const sent = sentBy(transactions, userId);

  // 1. heading for a limit
  if (day >= 7) {
    categories
      .filter((c) => c.limit > 0 && c.spent > 0 && c.spent <= c.limit && (c.spent / day) * days > c.limit)
      .sort((a, b) => b.spent / b.limit - a.spent / a.limit)
      .slice(0, 1)
      .forEach((c) => {
        const reach = Math.min(days, Math.ceil(c.limit / (c.spent / day)));
        out.push({ id: `pace-${c.name}`, tone: 'warning', icon: 'chart', title: `${c.name} is on track to pass its limit`, text: `At this pace you'll pass your ${money(c.limit)} ${c.name} limit around ${shortDate(new Date(now.getFullYear(), now.getMonth(), reach))}.` });
      });
  }

  // 2. a payment much bigger than usual in its category, in the last week
  const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
  const unusual = sent
    .filter((t) => new Date(t.timestamp) >= weekAgo)
    .map((t) => {
      const before = sent.filter((o) => o.category === t.category && new Date(o.timestamp) < new Date(t.timestamp));
      if (before.length < 3) return null;
      const usual = before.reduce((s, o) => s + o.amount, 0) / before.length;
      return t.amount > usual * 2.5 && t.amount - usual >= 500 ? { t, usual } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.t.amount - a.t.amount)[0];
  if (unusual) {
    out.push({ id: `unusual-${unusual.t._id}`, tone: 'info', icon: 'tag', title: 'A larger payment than usual', text: `${money(unusual.t.amount)} to ${payeeOf(unusual.t, userId).name} on ${unusual.t.category} is well above your usual ${money(Math.round(unusual.usual))} there.`, transaction: unusual.t._id });
  }

  // 3. a category running well ahead of the same days last month
  if (day >= 5) {
    const start = monthStart(now);
    const lastStart = monthStart(now, -1);
    const lastEnd = new Date(lastStart.getFullYear(), lastStart.getMonth(), 1 + day);
    const total = (from, to, name) => sent.filter((t) => t.category === name && new Date(t.timestamp) >= from && new Date(t.timestamp) < to).reduce((s, t) => s + cents(t.amount), 0) / 100;
    const surge = [...new Set(sent.map((t) => t.category))]
      .map((name) => ({ name, now: total(start, new Date(now.getFullYear(), now.getMonth() + 1, 1), name), before: total(lastStart, lastEnd, name) }))
      .filter((c) => c.before > 0 && c.now >= c.before * 1.4 && c.now - c.before >= 500)
      .sort((a, b) => b.now - b.before - (a.now - a.before))[0];
    if (surge) out.push({ id: `surge-${surge.name}`, tone: 'info', icon: 'chart', title: `More on ${surge.name} than last month`, text: `${money(surge.now)} so far, against ${money(surge.before)} by this day last month (${Math.round((surge.now / surge.before - 1) * 100)}% more).` });
  }

  // 4. a payment that looks like it repeats every month
  const recurring = detectRecurring(transactions, userId, reminders)[0];
  if (recurring) {
    out.push({ id: `recurring-${recurring.upiId}`, tone: 'tip', icon: 'history', title: 'Looks like a monthly payment', text: `You've paid ${recurring.name} about ${money(recurring.amount)} around the ${ordinal(recurring.day)} for ${recurring.months} months. Want a reminder?`, action: { type: 'reminder', label: 'Set a reminder', reminder: recurring } });
  }

  // 5. a limit worth setting, from what you usually spend
  const thisMonth = monthStart(now);
  const full = [1, 2, 3].map((back) => ({ from: monthStart(now, -back), to: monthStart(now, -back + 1) })).filter((m) => m.from < thisMonth);
  // fixed payments such as rent are what reminders are for; a limit only makes sense for spending that varies
  const fixed = new Set(['Rent', ...detectRecurring(transactions, userId, []).map((r) => r.category)]);
  const suggestion = categories
    .filter((c) => !(c.limit > 0) && !fixed.has(c.name))
    .map((c) => {
      const totals = full
        .map((m) => sent.filter((t) => t.category === c.name && new Date(t.timestamp) >= m.from && new Date(t.timestamp) < m.to).reduce((s, t) => s + cents(t.amount), 0) / 100)
        .filter((n) => n > 0);
      return { name: c.name, months: totals.length, average: totals.length ? totals.reduce((s, n) => s + n, 0) / totals.length : 0 };
    })
    .filter((c) => c.months >= 2 && c.average >= 200)
    .sort((a, b) => b.average - a.average)[0];
  if (suggestion) {
    const limit = Math.ceil((suggestion.average * 1.1) / 100) * 100;
    out.push({ id: `limit-${suggestion.name}`, tone: 'tip', icon: 'wallet', title: `A limit for ${suggestion.name}?`, text: `You usually spend about ${money(Math.round(suggestion.average))} a month on ${suggestion.name}. A limit of ${money(limit)} would warn you before you go over.`, action: { type: 'limit', label: `Set ${money(limit)} limit`, category: suggestion.name, amount: limit } });
  }

  return out.slice(0, 4);
};
