import { limitState, withMonthlySpent } from './utils';

test('limit warnings start at 80% and change once the limit is passed', () => {
  expect(limitState(79.99, 100)).toBe('');
  expect(limitState(80, 100)).toBe('near');
  expect(limitState(100, 100)).toBe('near');
  expect(limitState(100.01, 100)).toBe('over');
  expect(limitState(50, 0)).toBe('');
});

test('limits count only what was sent this calendar month', () => {
  const sent = (amount, timestamp, from = 'me', category = 'Food') => ({ amount, timestamp, category, senderId: { _id: from } });
  const list = [sent(0.1, new Date(2026, 11, 1)), sent(0.2, new Date(2026, 11, 5), 'me', 'food'), sent(500, new Date(2026, 10, 30, 23, 59)), sent(70, new Date(2026, 11, 2), 'friend')];
  const [food, rent] = withMonthlySpent([{ name: 'Food', spent: 999, limit: 10 }, { name: 'Rent', spent: 40, limit: 0 }], list, 'me', new Date(2026, 11, 8));
  expect(food).toEqual({ name: 'Food', spent: 0.3, limit: 10 });
  expect(rent.spent).toBe(0);
});
