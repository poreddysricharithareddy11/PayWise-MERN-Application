import { render, screen, fireEvent } from '@testing-library/react';
import SendMoneyForm from './components/SendMoneyForm';
import { lookupRecipient, sendMoney } from './api';
import { amountProblem, toCsv } from './utils';

jest.mock('./api', () => ({ lookupRecipient: jest.fn(), sendMoney: jest.fn() }));

const props = {
  user: { userId: 'me' },
  account: { balance: 1000, categories: [{ name: 'Other', spent: 0, limit: 0 }, { name: 'Food', spent: 250, limit: 300 }] },
  transactions: [],
  onTransactionSuccess: () => {},
  onManageCategories: () => {},
  onDone: () => {},
};
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => sessionStorage.clear());

test('shows who is being paid, warns about the limit, and reuses the request id on retry', async () => {
  lookupRecipient.mockResolvedValue({ name: 'Ravi', upiId: 'ravi@upi' });
  sendMoney
    .mockRejectedValueOnce({ request: {} }) // connection dropped: outcome unknown
    .mockResolvedValueOnce({ transaction: { _id: 't1', amount: 100, category: 'Food', timestamp: Date.now() }, duplicate: true });
  render(<SendMoneyForm {...props} />);

  type(/receiver upi/i, 'ravi@upi');
  click('Continue');
  expect(await screen.findByText('Ravi')).toBeInTheDocument();

  type('Amount', '100');
  click(/Food/);
  expect(screen.getByText(/over its ₹300.00 limit for this month/)).toBeInTheDocument();
  click('Continue');

  type('Your password', 'secret');
  click('Pay ₹100.00');
  expect(await screen.findByRole('alert')).toHaveTextContent("you won't be charged twice");
  click('Pay ₹100.00');
  expect(await screen.findByText('Money transferred successfully!')).toBeInTheDocument();

  const [first, second] = sendMoney.mock.calls.map(([payload]) => payload);
  expect(first.requestId).toBeTruthy();
  expect(second.requestId).toBe(first.requestId);
});

test('amounts that cannot be sent are explained', () => {
  expect(amountProblem('1000', 1000)).toBe('');
  expect(amountProblem('0', 1000)).toMatch(/more than zero/);
  expect(amountProblem('1.234', 1000)).toMatch(/2 decimal/);
  expect(amountProblem('1e3', 5000)).toMatch(/2 decimal/);
  expect(amountProblem('1001', 1000)).toMatch(/only have/);
});

test('CSV export neutralises spreadsheet formulas', () => {
  const csv = toCsv([{ _id: '1', amount: 5, category: '=2+2', timestamp: 0, senderId: { _id: 'me' }, receiverId: { name: 'A "B"', upiId: 'a@upi' } }], 'me');
  expect(csv).toContain('"\'=2+2"');
  expect(csv).toContain('"A ""B"""');
});
