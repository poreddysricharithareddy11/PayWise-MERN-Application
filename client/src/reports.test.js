import { buildReport } from './reports';

const me = { _id: 'me', name: 'Me', upiId: 'me@upi' };
const ravi = { _id: 'r', name: 'Ravi', upiId: 'ravi@upi' };
const txn = (id, from, to, amount, category, date) => ({ _id: id, senderId: from, receiverId: to, amount, category, timestamp: date.toISOString() });
const now = new Date(2026, 11, 15);
const list = [
  txn('1', me, ravi, 100.1, 'Food', new Date(2026, 11, 2)),
  txn('2', me, ravi, 200.2, 'Rent', new Date(2026, 11, 2)),
  txn('3', ravi, me, 50, 'Other', new Date(2026, 11, 10)),
  txn('4', me, ravi, 150, 'Food', new Date(2026, 10, 30, 23, 59)),
];

test('totals, comparison, categories, payees and daily trend for this month', () => {
  const r = buildReport(list, 'me', 'month', now);
  expect([r.spent, r.received, r.net, r.payments, r.average]).toEqual([300.3, 50, -250.3, 2, 150.15]);
  expect(r.change).toBe(100);
  expect(r.categories.map((c) => [c.key, c.amount])).toEqual([['Rent', 200.2], ['Food', 100.1]]);
  expect(r.payees[0]).toMatchObject({ name: 'Ravi', amount: 300.3, count: 2 });
  expect(r.largest._id).toBe('2');
  expect(r.trend).toHaveLength(15); // stops at today
  expect(r.highlights.map((h) => h.label)).toEqual(['Biggest category', 'Highest spending day', 'Daily average', 'Month-end estimate']);
  expect(r.highlights[0]).toMatchObject({ value: 'Rent', note: '67% of your spending' });
  expect(r.highlights[2].amount).toBe(20.02);
  expect(r.highlights[3].amount).toBe(620.62);
  expect(r.trend[1]).toMatchObject({ label: '2', spent: 300.3 });
});

test('last month, longer periods and an empty history', () => {
  expect(buildReport(list, 'me', 'last', now).spent).toBe(150);
  expect(buildReport(list, 'me', 'last', now).trend).toHaveLength(30);
  expect(buildReport(list, 'me', 'month', new Date(2026, 11, 3)).highlights).toHaveLength(3); // no estimate yet
  expect(buildReport(list, 'me', '3m', now).trend).toHaveLength(3);
  expect(buildReport(list, 'me', 'all', now)).toMatchObject({ spent: 450.3, change: null });
  const empty = buildReport([], 'me', 'month', now);
  expect([empty.spent, empty.average, empty.change, empty.largest]).toEqual([0, 0, null, null]);
});
