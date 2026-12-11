import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

// axios ships ES modules that this Jest setup can't parse
jest.mock('./api', () => ({
  setUnauthorizedHandler: () => {},
  forgotPassword: jest.fn(),
  resetPassword: jest.fn(),
}));
const api = require('./api');

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  jest.clearAllMocks();
});

test('renders the login screen without a default password hint', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument();
  expect(screen.queryByText(/default password/i)).not.toBeInTheDocument();
});

test('switches to registration and rejects mismatched passwords', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill('Full name', 'Asha');
  fill('Email', 'not-an-email');
  fill('UPI ID', 'asha@upi');
  fill('Phone number', '9000000009');
  fill('Password', 'one');
  fill('Confirm password', 'two');
  fireEvent.click(screen.getByRole('button', { name: 'Register' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
  fill('Email', 'asha@gmail.com');
  fireEvent.click(screen.getByRole('button', { name: 'Register' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match.');
});

test('forgot password sends a reset link for the account entered', async () => {
  api.forgotPassword.mockResolvedValue({ msg: 'If an account with an email matches, a reset link has been sent to that email.' });
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
  fireEvent.change(screen.getByLabelText('Email, UPI ID or phone number'), { target: { value: ' asha@upi ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
  expect(await screen.findByText(/reset link has been sent/)).toBeInTheDocument();
  expect(api.forgotPassword).toHaveBeenCalledWith('asha@upi');
  fireEvent.click(screen.getByRole('button', { name: 'Back to login' }));
  expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument();
});

test('a reset link opens the new password screen and hides the token from the address bar', async () => {
  const token = 'a'.repeat(64);
  window.history.replaceState(null, '', '/#reset=' + token);
  api.resetPassword.mockResolvedValue({ msg: 'Password changed.' });
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Set a new password' })).toBeInTheDocument();
  expect(window.location.hash).toBe('');
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Admin@123' } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Admin@124' } });
  expect(screen.getByText('Passwords do not match yet.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Admin@123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
  expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  expect(api.resetPassword).toHaveBeenCalledWith(token, 'Admin@123');
});
