import { buildInsights, detectRecurring, ordinal, payeeHabits, recentDuplicate, reminderList, reminderStatus } from './insights';

const now = new Date(2026, 11, 15, 12); // 15 December 2026
const ME = { _id: 'me', name: 'Asha', upiId: 'asha@upi' };
const LAND = { _id: 'l', name: 'Landlord', upiId: 'land@upi' };
const RAVI = { _id: 'r', name: 'Ravi', upiId: 'ravi@upi' };
let n = 0;
const paid = (y, m, d, amount, category, to, hour = 10, minute = 0) => ({ _id: `t${++n}`, amount, category, timestamp: new Date(y, m, d, hour, minute), senderId: ME, receiverId: to });
// MongoDB ids begin with their creation time
const idAt = (date) => Math.floor(date / 1000).toString(16).padStart(8, '0') + '0'.repeat(16);
const reminder = (day, to = LAND, created = new Date(2026, 8, 1)) => ({ _id: idAt(created), upiId: to.upiId, name: to.name, amount: 3000, category: 'Rent', day });
const state = (r, list = []) => reminderStatus(r, list, 'me', now);

test('ordinals', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 28].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '28th']);
});

test('reminder states follow the due day and this month\'s payments', () => {
  expect(state(reminder(1))).toEqual({ state: 'overdue', when: '14 days late' });
  expect(state(reminder(14))).toEqual({ state: 'overdue', when: '1 day late' });
  expect(state(reminder(15))).toEqual({ state: 'today', when: 'Due today' });
  expect(state(reminder(16))).toEqual({ state: 'soon', when: 'Due in 1 day' });
  expect(state(reminder(18))).toEqual({ state: 'soon', when: 'Due in 3 days' });
  expect(state(reminder(22))).toEqual({ state: 'later', when: 'Due on the 22nd' });
  expect(state(reminder(1), [paid(2026, 11, 2, 3000, 'Rent', LAND)])).toEqual({ state: 'paid', when: 'Paid this month' });
  // a payment to someone else, or last month, does not count
  expect(state(reminder(1), [paid(2026, 11, 2, 3000, 'Rent', RAVI), paid(2026, 10, 2, 3000, 'Rent', LAND)]).state).toBe('overdue');
});

test('a reminder made after this month\'s due day waits for next month', () => {
  const fresh = reminder(1, LAND, new Date(2026, 11, 10));
  expect(state(fresh)).toEqual({ state: 'later', when: 'Starts 1 Jan' });
  expect(state(reminder(20, LAND, new Date(2026, 11, 10))).state).toBe('later');
  expect(state(reminder(12, LAND, new Date(2026, 11, 3))).state).toBe('overdue'); // made before the due day
});

test('reminders are listed most urgent first', () => {
  const list = reminderList([reminder(25), reminder(1, RAVI), reminder(16), reminder(15)], [], 'me', now);
  expect(list.map((r) => r.state)).toEqual(['overdue', 'today', 'soon', 'later']);
});

test('what you usually pay a person', () => {
  const list = [paid(2026, 11, 3, 250, 'Food', RAVI), paid(2026, 10, 3, 250, 'Food', RAVI), paid(2026, 9, 3, 500, 'Other', RAVI), paid(2026, 8, 3, 100, 'Food', RAVI), paid(2026, 7, 3, 75, 'Food', LAND)];
  expect(payeeHabits(list, 'me', 'ravi@upi')).toEqual({ category: 'Food', amounts: [250, 500, 100], payments: 4 });
  expect(payeeHabits(list, 'me', 'nobody@upi')).toBeNull();
});

test('the same payment a moment ago is flagged', () => {
  const list = [paid(2026, 11, 15, 250, 'Food', RAVI, 11, 55), paid(2026, 11, 15, 90, 'Food', RAVI, 11, 58), paid(2026, 11, 15, 400, 'Food', RAVI, 11, 20)];
  expect(recentDuplicate(list, 'me', 'ravi@upi', 250, now)).toBe(list[0]);
  expect(recentDuplicate(list, 'me', 'ravi@upi', 400, now)).toBeNull(); // 40 minutes ago
  expect(recentDuplicate(list, 'me', 'land@upi', 250, now)).toBeNull();
  expect(recentDuplicate(list, 'me', 'ravi@upi', 251, now)).toBeNull();
});

test('monthly payments are recognised, and only when they really repeat', () => {
  const rent = [paid(2026, 8, 1, 3000, 'Rent', LAND), paid(2026, 9, 2, 3000, 'Rent', LAND), paid(2026, 10, 3, 3050, 'Rent', LAND)];
  expect(detectRecurring(rent, 'me')).toEqual([{ upiId: 'land@upi', name: 'Landlord', amount: 3000, category: 'Rent', day: 2, months: 3 }]);
  expect(detectRecurring(rent, 'me', [reminder(2)])).toEqual([]); // already has a reminder
  expect(detectRecurring(rent.slice(0, 2), 'me')).toEqual([]); // only two months
  const varying = [paid(2026, 8, 1, 3000, 'Rent', RAVI), paid(2026, 9, 1, 4500, 'Rent', RAVI), paid(2026, 10, 1, 3000, 'Rent', RAVI)];
  expect(detectRecurring(varying, 'me')).toEqual([]);
  const scattered = [paid(2026, 8, 1, 500, 'Food', RAVI), paid(2026, 9, 12, 500, 'Food', RAVI), paid(2026, 10, 25, 500, 'Food', RAVI)];
  expect(detectRecurring(scattered, 'me')).toEqual([]);
  const manyInOneMonth = [paid(2026, 10, 1, 500, 'Food', RAVI), paid(2026, 10, 8, 500, 'Food', RAVI), paid(2026, 10, 15, 500, 'Food', RAVI)];
  expect(detectRecurring(manyInOneMonth, 'me')).toEqual([]);
});

const find = (list, kind) => list.find((i) => i.id.startsWith(kind));

test('warns when a limit is on course to be passed, with the date', () => {
  const categories = [{ name: 'Shopping', spent: 600, limit: 1000 }, { name: 'Food', spent: 100, limit: 1000 }];
  const pace = find(buildInsights([], 'me', categories, [], now), 'pace');
  expect(pace.text).toContain('Shopping limit around 25 Dec'); // 600 in 15 days = 40 a day, so 1,000 on day 25
  expect(find(buildInsights([], 'me', categories, [], new Date(2026, 11, 3)), 'pace')).toBeUndefined(); // too early
  expect(find(buildInsights([], 'me', [{ name: 'Shopping', spent: 1200, limit: 1000 }], [], now), 'pace')).toBeUndefined(); // already over: the alert covers it
});

test('flags an unusually large recent payment', () => {
  const history = [paid(2026, 5, 3, 200, 'Shopping', RAVI), paid(2026, 6, 3, 250, 'Shopping', RAVI), paid(2026, 7, 3, 150, 'Shopping', RAVI)];
  const big = paid(2026, 11, 13, 1200, 'Shopping', RAVI);
  expect(find(buildInsights([...history, big], 'me', [], [], now), 'unusual').text).toContain('₹1,200.00 to Ravi on Shopping');
  expect(find(buildInsights([...history, paid(2026, 11, 13, 400, 'Shopping', RAVI)], 'me', [], [], now), 'unusual')).toBeUndefined();
  expect(find(buildInsights([...history, paid(2026, 10, 1, 1200, 'Shopping', RAVI)], 'me', [], [], now), 'unusual')).toBeUndefined(); // not recent
  expect(find(buildInsights([history[0], big], 'me', [], [], now), 'unusual')).toBeUndefined(); // too little history
});

test('flags a category running ahead of the same days last month', () => {
  const list = [paid(2026, 10, 4, 300, 'Food', RAVI), paid(2026, 10, 25, 2000, 'Food', RAVI), paid(2026, 11, 4, 900, 'Food', RAVI)];
  const surge = find(buildInsights(list, 'me', [], [], now), 'surge');
  expect(surge.text).toContain('₹900.00 so far, against ₹300.00');
  expect(surge.text).toContain('200% more');
});

test('suggests a reminder for a monthly payment and a limit from usual spending', () => {
  const rent = [paid(2026, 8, 1, 3000, 'Rent', LAND), paid(2026, 9, 2, 3000, 'Rent', LAND), paid(2026, 10, 3, 3000, 'Rent', LAND)];
  const groceries = [paid(2026, 9, 9, 400, 'Groceries', RAVI), paid(2026, 10, 9, 600, 'Groceries', RAVI)];
  const insights = buildInsights([...rent, ...groceries], 'me', [{ name: 'Groceries', spent: 0, limit: 0 }, { name: 'Rent', spent: 0, limit: 3500 }], [], now);
  const recurring = find(insights, 'recurring');
  expect(recurring.action).toMatchObject({ type: 'reminder', reminder: { upiId: 'land@upi', amount: 3000, day: 2 } });
  const limit = find(insights, 'limit');
  expect(limit.action).toEqual({ type: 'limit', label: 'Set ₹600.00 limit', category: 'Groceries', amount: 600 }); // average 500, plus 10%, rounded up
  expect(limit.text).toContain('about ₹500.00 a month on Groceries');
  expect(buildInsights([], 'me', [], [], now)).toEqual([]);
  // no limit is suggested for rent, which is fixed and already has the reminder suggestion
  const noLimit = buildInsights(rent, 'me', [{ name: 'Rent', spent: 0, limit: 0 }], [], now);
  expect(find(noLimit, 'limit')).toBeUndefined();
  expect(find(noLimit, 'recurring')).toBeDefined();
  // a category paid to a recurring payee is fixed too, whatever it is called
  const fees = [paid(2026, 8, 5, 800, 'Other', RAVI), paid(2026, 9, 5, 800, 'Other', RAVI), paid(2026, 10, 5, 800, 'Other', RAVI)];
  expect(find(buildInsights(fees, 'me', [{ name: 'Other', spent: 0, limit: 0 }], [], now), 'limit')).toBeUndefined();
});

test('a payment in another category to the same person does not count as paying the reminder', () => {
  expect(state(reminder(1), [paid(2026, 11, 2, 200, 'Food', LAND)]).state).toBe('overdue');
});

test('AutoPay reminders show what AutoPay will do or did', () => {
  const auto = (day, extra = {}) => ({ ...reminder(day), autopay: true, autopayFrom: '2026-12', ...extra });
  expect(state(auto(20))).toEqual({ state: 'auto', when: 'AutoPay on 20 Dec' });
  expect(state(auto(10))).toEqual({ state: 'auto', when: 'AutoPay paying today' });
  expect(state(auto(10, { autopayStatus: 'paid', autopayPaidPeriod: '2026-12' }))).toEqual({ state: 'paid', when: 'Paid by AutoPay' });
  expect(state(auto(10, { autopayStatus: 'skipped', autopayPaidPeriod: '2026-12' }))).toEqual({ state: 'paid', when: 'Skipped: already paid' });
  expect(state(auto(10, { autopayFrom: '2027-01' }))).toEqual({ state: 'auto', when: 'AutoPay from 10 Jan' });
  // last month's success does not count for this month
  expect(state(auto(20, { autopayStatus: 'paid', autopayPaidPeriod: '2026-11' })).state).toBe('auto');
  const failed = state(auto(10, { autopayStatus: 'failed', autopayNote: 'Insufficient funds.' }));
  expect(failed).toMatchObject({ state: 'overdue', when: 'AutoPay failed: Insufficient funds.' });
  // a failed AutoPay is due again on Home (so it can be paid by hand); a pending one is not
  const list = reminderList([auto(10, { _id: 'a'.repeat(24), autopayStatus: 'failed', autopayNote: 'Insufficient funds.' }), auto(20, { _id: 'b'.repeat(24) })], [], 'me', now);
  expect(list.map((r) => r.state)).toEqual(['overdue', 'auto']);
});
