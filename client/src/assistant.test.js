import { answerQuestion, retrieve } from './assistant';

const now = new Date(2026, 11, 15, 12); // 15 December 2026
const ME = { _id: 'me', name: 'Asha Rao', upiId: 'asha@upi' };
const RAVI = { _id: 'r', name: 'Ravi Kumar', upiId: 'ravi@upi' };
const MEENA = { _id: 'm', name: 'Meena Shah', upiId: 'meena@upi' };
const LAND = { _id: 'l', name: 'Landlord', upiId: 'land@upi' };
let id = 0;
const paid = (month, day, amount, category, to) => ({ _id: `t${++id}`, amount, category, timestamp: new Date(2026, month, day, 10), senderId: ME, receiverId: to });
const got = (month, day, amount, category, from) => ({ _id: `t${++id}`, amount, category, timestamp: new Date(2026, month, day, 10), senderId: from, receiverId: ME });

const transactions = [
  paid(11, 2, 250, 'Food', RAVI),
  paid(11, 5, 1200, 'Shopping', MEENA),
  paid(11, 10, 99.5, 'Food', RAVI),
  paid(11, 14, 500, 'Groceries', MEENA),
  paid(10, 20, 800, 'Food', RAVI),
  paid(10, 3, 3000, 'Rent', LAND),
  got(11, 12, 300, 'Other', RAVI),
  got(10, 25, 100, 'Other', MEENA),
].sort((a, b) => b.timestamp - a.timestamp);

const categories = [
  { name: 'Shopping', spent: 1200, limit: 1000 },
  { name: 'Groceries', spent: 500, limit: 600 },
  { name: 'Food', spent: 349.5, limit: 0 },
  { name: 'Rent', spent: 0, limit: 0 },
  { name: 'Other', spent: 0, limit: 0 },
];
const data = { transactions, userId: 'me', categories, balance: 1234.5, now };
const ask = (question, previous) => answerQuestion(question, data, previous);

test('totals for a period, a category and a person', () => {
  expect(ask('How much did I spend this month?').text).toBe('You spent ₹2,049.50 this month across 4 payments.');
  expect(ask('how much did i spend on food last month').text).toBe('You spent ₹800.00 on Food last month across 1 payment.');
  expect(ask('How much did I pay Ravi?').text).toContain('₹1,149.50');
  expect(ask('How much did Ravi send me?').text).toBe('You received ₹300.00 from Ravi Kumar in total across 1 payment.');
  expect(ask('how much did I receive in november').text).toContain('₹100.00');
  expect(ask('may I know how much I spent').text).toContain('₹2,049.50'); // "may" is not the month
});

test('the answer comes with the transactions it was based on', () => {
  const answer = ask('How much did I spend on food this month?');
  expect(answer.sources.map((t) => t.amount)).toEqual([99.5, 250]);
  expect(answer.count).toBe(2);
  expect(retrieve(transactions, 'me', { from: new Date(2026, 10, 1), to: new Date(2026, 11, 1), direction: 'sent' })).toHaveLength(2);
});

test('breakdowns, rankings and the biggest payment', () => {
  const where = ask('Where did my money go this month?');
  expect(where.lines.map((l) => [l.label, l.amount])).toEqual([['Shopping', 1200], ['Groceries', 500], ['Food', 349.5]]);
  expect(ask('Which category did I spend the most on?').text).toContain('Shopping');
  const who = ask('Who did I pay the most?');
  expect(who.text).toContain('You paid Meena Shah the most');
  expect(who.lines[0]).toMatchObject({ label: 'Meena Shah', amount: 1700 });
  expect(ask('What was my biggest payment in November?').text).toContain('₹3,000.00 to Landlord');
  expect(ask('Which day did I spend the most?').text).toContain('5 Dec');
});

test('comparisons are like for like', () => {
  const answer = ask('Compare with last month');
  expect(answer.text).toContain('₹2,049.50');
  expect(answer.text).toContain('32% less');
  expect(answer.text).toContain('the same days last month');
  expect(ask('compare food this month vs last month').text).toContain('₹349.50');
});

test('limits, forecast, balance and summary', () => {
  const limits = ask('Am I within my limits?');
  expect(limits.text).toContain('over your limit for Shopping');
  expect(limits.text).toContain('close to your limit for Groceries');
  expect(ask('Month-end estimate').text).toContain('₹4,235.53'); // 2049.50 / 15 days = 136.63 a day, over 31 days
  expect(ask('what is my balance').text).toBe('Your PayWise balance is ₹1,234.50.');
  const summary = ask('Give me a summary');
  expect(summary.text).toContain('This month you spent ₹2,049.50 in 4 payments and received ₹300.00.');
  expect(summary.text).toContain('Most went to Shopping');
});

test('counts, averages and lists', () => {
  expect(ask('How many payments did I make this month?').text).toContain('4 payments');
  expect(ask('what is my average payment this month').text).toContain('₹512.38');
  expect(ask('daily average spend this month').text).toContain('₹136.63 a day');
  const latest = ask('show my latest 3 transactions');
  expect(latest.sources.map((t) => t.amount)).toEqual([500, 300, 99.5]);
  expect(ask('show my transactions with Meena').sources).toHaveLength(3);
});

test('short follow-up questions keep the earlier question', () => {
  const first = ask('How much did I spend on food this month?');
  const second = ask('and last month?', first.memory);
  expect(second.text).toBe('You spent ₹800.00 on Food last month across 1 payment.');
  expect(ask('what about groceries?', second.memory).text).toContain('Groceries');
});

test('unknown questions, empty results and ambiguous names are handled', () => {
  expect(ask('blah blah').text).toContain("I didn't catch that");
  expect(ask('hello').text).toContain('Hi!');
  expect(ask('How much did I spend in March?').text).toBe("I couldn't find any payments in March 2026.");
  expect(ask('   ')).toBeNull();
});

test('two people with the same first name are not mixed up', () => {
  const teja = { _id: 'rt', name: 'Ravi Teja', upiId: 'raviteja@upi' };
  const more = [...transactions, paid(11, 1, 40, 'Food', teja)];
  const withBoth = { ...data, transactions: more };
  expect(answerQuestion('How much did I pay Ravi?', withBoth).text).toContain('More than one person matches');
  expect(answerQuestion('How much did I pay Ravi Teja?', withBoth).text).toContain('₹40.00');
  expect(answerQuestion('how much did I pay raviteja@upi', withBoth).text).toContain('₹40.00');
});

test('nothing in the question can break the answer logic', () => {
  ['(((', '$^.*+?', 'ravi.*', '\\', '[a-z]', 'how much did I pay (ravi', '1e999 spent'].forEach((text) => {
    expect(() => answerQuestion(text, data)).not.toThrow();
  });
});

test('commands prepare a payment or a limit change; they never carry one out', () => {
  const pay = ask('Pay Ravi 500 for food');
  expect(pay.action).toEqual({ type: 'pay', label: 'Open payment', recipient: 'ravi@upi', amount: '500', category: 'Food' });
  expect(pay.text).toContain('confirm with your password');
  expect(ask('send meena 1,000').action).toMatchObject({ recipient: 'meena@upi', amount: '1000', category: 'Groceries' }); // her usual, newest first
  expect(ask('pay ravi@upi 250.50').action.amount).toBe('250.5'); // digits in the UPI ID are not the amount
  expect(ask('pay ravi').action.amount).toBe('');
  expect(ask('pay someone 500').action).toBeUndefined();
  expect(ask('pay ravi 99999').text).toContain('more than your balance');
  expect(ask('pay ravi 0').action).toBeUndefined();
  expect(ask('pay ravi 1.234').action).toBeUndefined();
  expect(ask('How much did I pay Ravi?').action).toBeUndefined(); // a question is still a question
});

test('limit commands', () => {
  expect(ask('Set food limit to 2k').action).toEqual({ type: 'limit', label: 'Set Food limit to ₹2,000.00', category: 'Food', amount: 2000 });
  expect(ask('set shopping budget 1,200.50').action.amount).toBe(1200.5);
  expect(ask('set food limit').text).toContain('How much a month?');
  expect(ask('set limit to 500').text).toContain('Which category?');
  expect(ask('remove shopping limit').action).toEqual({ type: 'limit', label: 'Remove Shopping limit', category: 'Shopping', amount: 0 });
  expect(ask('remove food limit').text).toContain("don't have a limit");
  expect(ask('Am I within my limits?').action).toBeUndefined();
});
