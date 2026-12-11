import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TransactionHistory from './components/TransactionHistory';
import { printWithPermission } from './components/PasswordGate';

jest.mock('./api', () => ({ verifyIdentity: jest.fn() }));
const api = require('./api');

const ME = { _id: 'me', name: 'Asha', upiId: 'asha@upi' };
const RAVI = { _id: 'r', name: 'Ravi', upiId: 'ravi@upi' };
const transactions = [{ _id: 't1', amount: 250, category: 'Food', timestamp: new Date(2026, 11, 1), senderId: ME, receiverId: RAVI }];

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  URL.createObjectURL = jest.fn(() => 'blob:x');
  URL.revokeObjectURL = jest.fn();
});
afterEach(() => jest.useRealTimers());

const openPrompt = () => {
  render(<TransactionHistory transactions={transactions} currentUserId="me" onOpen={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
};

test('downloading a CSV asks for the password first', () => {
  openPrompt();
  expect(screen.getByRole('heading', { name: 'Download CSV' })).toBeInTheDocument();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test('a wrong password does not download anything', async () => {
  api.verifyIdentity.mockRejectedValue({ response: { data: { msg: 'Incorrect password.' } } });
  openPrompt();
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect password.');
  act(() => jest.runAllTimers());
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test('the right password downloads the file', async () => {
  api.verifyIdentity.mockResolvedValue({ ok: true });
  openPrompt();
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Admin@123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Download CSV' })).not.toBeInTheDocument());
  expect(api.verifyIdentity).toHaveBeenCalledWith({ password: 'Admin@123' });
  act(() => jest.runAllTimers());
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('heading', { name: 'Download CSV' })).not.toBeInTheDocument();
});

test('cancel closes the prompt without downloading', () => {
  openPrompt();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  act(() => jest.runAllTimers());
  expect(screen.queryByRole('heading', { name: 'Download CSV' })).not.toBeInTheDocument();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test('printing is unlocked only for the approved print, then locked again', () => {
  window.print = jest.fn(() => expect(document.body.classList.contains('print-allowed')).toBe(true));
  expect(document.body.classList.contains('print-allowed')).toBe(false);
  printWithPermission();
  expect(window.print).toHaveBeenCalled();
  window.dispatchEvent(new Event('afterprint'));
  expect(document.body.classList.contains('print-allowed')).toBe(false);
});
