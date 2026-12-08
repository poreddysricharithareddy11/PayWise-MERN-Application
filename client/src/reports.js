// All report figures are worked out here from the user's transaction list, in local time.
import { describeTransaction } from './utils';

export const PERIODS = [
  { id: 'month', label: 'This month' },
  { id: 'last', label: 'Last month' },
  { id: '3m', label: '3 months' },
  { id: '6m', label: '6 months' },
  { id: 'all', label: 'All time' },
];

const monthStart = (now, offset) => new Date(now.getFullYear(), now.getMonth() + offset, 1);

// [from, to) for the period, plus the equally long period before it (for comparison)
export const periodRange = (id, now = new Date()) => {
  const end = monthStart(now, 1);
  if (id === 'month') return { from: monthStart(now, 0), to: end, previous: [monthStart(now, -1), monthStart(now, 0)] };
  if (id === 'last') return { from: monthStart(now, -1), to: monthStart(now, 0), previous: [monthStart(now, -2), monthStart(now, -1)] };
  if (id === '3m') return { from: monthStart(now, -2), to: end, previous: [monthStart(now, -5), monthStart(now, -2)] };
  if (id === '6m') return { from: monthStart(now, -5), to: end, previous: [monthStart(now, -11), monthStart(now, -5)] };
  return { from: new Date(0), to: end, previous: null };
};

const round = (n) => Math.round(n * 100) / 100;
const sum = (list) => round(list.reduce((total, t) => total + t.amount, 0));
const within = (list, from, to) =>
  list.filter((t) => new Date(t.timestamp) >= from && new Date(t.timestamp) < to);

const groupTotals = (list, keyOf) => {
  const groups = new Map();
  list.forEach((t) => {
    const { key, ...info } = keyOf(t);
    const group = groups.get(key) || { key, ...info, amount: 0, count: 0 };
    group.amount = round(group.amount + t.amount);
    group.count += 1;
    groups.set(key, group);
  });
  return [...groups.values()].sort((a, b) => b.amount - a.amount);
};

// Daily bars for a single month, monthly bars for anything longer
const buildTrend = (list, userId, id, from, to, now) => {
  const daily = id === 'month' || id === 'last';
  let start = from;
  if (id === 'all') {
    const first = list.length ? new Date(Math.min(...list.map((t) => new Date(t.timestamp)))) : now;
    start = new Date(first.getFullYear(), first.getMonth(), 1);
  }
  // don't draw days or months that haven't happened yet
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const end = to < tomorrow ? to : tomorrow;
  const buckets = [];
  for (let d = new Date(start); d < end; ) {
    const next = daily
      ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
      : new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const items = within(list, d, next);
    buckets.push({
      label: daily ? String(d.getDate()) : d.toLocaleString('en-IN', { month: 'short', year: '2-digit' }),
      spent: sum(items.filter((t) => describeTransaction(t, userId).sent)),
      received: sum(items.filter((t) => !describeTransaction(t, userId).sent)),
    });
    d = next;
  }
  return buckets;
};

// Short plain-language facts about the spending in a period
const buildHighlights = (sent, spent, periodId, now) => {
  if (!sent.length) return [];
  const facts = [];
  const [top] = groupTotals(sent, (t) => ({ key: t.category }));
  facts.push({ icon: 'tag', label: 'Biggest category', value: top.key, note: `${Math.round((top.amount / spent) * 100)}% of your spending` });

  const [day] = groupTotals(sent, (t) => ({ key: new Date(t.timestamp).toDateString() }));
  facts.push({ icon: 'chart', label: 'Highest spending day', value: new Date(day.key).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), amount: day.amount });

  if (periodId === 'month') {
    const perDay = round(spent / now.getDate());
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    facts.push({ icon: 'wallet', label: 'Daily average', amount: perDay });
    // too early in the month to project anything meaningful
    if (now.getDate() >= 7) facts.push({ icon: 'history', label: 'Month-end estimate', amount: round((spent / now.getDate()) * days), note: 'If you keep this pace' });
  }
  return facts;
};

export const buildReport = (transactions, userId, periodId, now = new Date()) => {
  const { from, to, previous } = periodRange(periodId, now);
  const items = within(transactions, from, to);
  const sent = items.filter((t) => describeTransaction(t, userId).sent);
  const received = items.filter((t) => !describeTransaction(t, userId).sent);
  const spent = sum(sent);
  const previousSpent = previous
    ? sum(within(transactions, ...previous).filter((t) => describeTransaction(t, userId).sent))
    : null;

  return {
    from,
    to,
    items,
    spent,
    received: sum(received),
    net: round(sum(received) - spent),
    payments: sent.length,
    average: sent.length ? round(spent / sent.length) : 0,
    largest: sent.reduce((max, t) => (!max || t.amount > max.amount ? t : max), null),
    // null when there is nothing to compare with
    change: previousSpent ? Math.round(((spent - previousSpent) / previousSpent) * 100) : null,
    categories: groupTotals(sent, (t) => ({ key: t.category })),
    payees: groupTotals(sent, (t) => {
      const { name, upiId } = describeTransaction(t, userId);
      return { key: upiId || name, name, upiId };
    }),
    trend: buildTrend(items, userId, periodId, from, to, now),
    highlights: buildHighlights(sent, spent, periodId, now),
  };
};
