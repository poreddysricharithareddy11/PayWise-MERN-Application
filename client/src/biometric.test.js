import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Login from './components/Login';
import SendMoneyForm from './components/SendMoneyForm';
import TransactionHistory from './components/TransactionHistory';
import { isSetUpHere, rememberDevice } from './biometric';

jest.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: jest.fn(() => true),
  platformAuthenticatorIsAvailable: jest.fn(() => Promise.resolve(true)),
  startAuthentication: jest.fn(),
  startRegistration: jest.fn(),
}));
jest.mock('./api', () => ({
  login: jest.fn(),
  lookupRecipient: jest.fn(),
  sendMoney: jest.fn(),
  verifyIdentity: jest.fn(),
  biometricLoginOptions: jest.fn(),
  biometricLogin: jest.fn(),
  biometricConfirmOptions: jest.fn(),
  biometricRegisterOptions: jest.fn(),
  biometricRegister: jest.fn(),
}));
const webauthn = require('@simplewebauthn/browser');
const api = require('./api');

const ME = { userId: 'me', name: 'Asha', upiId: 'asha@upi' };
const SIGNED = { id: 'cred1', response: {} };

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  webauthn.browserSupportsWebAuthn.mockReturnValue(true);
  webauthn.platformAuthenticatorIsAvailable.mockResolvedValue(true);
  api.biometricConfirmOptions.mockResolvedValue({ options: { challenge: 'c' }, challengeId: 'ch1' });
  webauthn.startAuthentication.mockResolvedValue(SIGNED);
  URL.createObjectURL = jest.fn(() => 'blob:x');
  URL.revokeObjectURL = jest.fn();
});

describe('login', () => {
  test('no fingerprint button when nobody set it up on this device', async () => {
    render(<Login setUser={() => {}} onSwitchToRegister={() => {}} />);
    await waitFor(() => expect(webauthn.platformAuthenticatorIsAvailable).not.toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /fingerprint/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });

  test('logs in with fingerprint or Face ID once set up, and the password still works', async () => {
    rememberDevice(ME, 'cred1');
    const setUser = jest.fn();
    api.biometricLoginOptions.mockResolvedValue({ options: { challenge: 'c' }, challengeId: 'ch1' });
    api.biometricLogin.mockResolvedValue({ token: 'tok', user: ME });
    render(<Login setUser={setUser} onSwitchToRegister={() => {}} />);
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /log in with fingerprint or face id/i }));
    await waitFor(() => expect(setUser).toHaveBeenCalledWith(ME));
    expect(api.biometricLogin).toHaveBeenCalledWith({ challengeId: 'ch1', response: SIGNED });
    expect(localStorage.getItem('token')).toBe('tok');
  });

  test('a cancelled fingerprint prompt shows a message and does not log in', async () => {
    rememberDevice(ME, 'cred1');
    const setUser = jest.fn();
    api.biometricLoginOptions.mockResolvedValue({ options: {}, challengeId: 'ch1' });
    webauthn.startAuthentication.mockRejectedValue(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    render(<Login setUser={setUser} onSwitchToRegister={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /log in with fingerprint/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/cancelled or timed out/);
    expect(setUser).not.toHaveBeenCalled();
  });
});

describe('paying', () => {
  const props = {
    user: ME,
    account: { balance: 1000, categories: [{ name: 'Other', spent: 0, limit: 0 }] },
    transactions: [],
    onTransactionSuccess: () => {},
    onManageCategories: () => {},
    onDone: () => {},
  };
  const toConfirm = async () => {
    api.lookupRecipient.mockResolvedValue({ name: 'Ravi', upiId: 'ravi@upi' });
    render(<SendMoneyForm {...props} />);
    fireEvent.change(screen.getByLabelText(/receiver upi/i), { target: { value: 'ravi@upi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('Ravi');
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  };

  test('only the password is offered when fingerprint is not set up', async () => {
    await toConfirm();
    expect(screen.getByLabelText('Your password')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Pay ₹100.00' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /fingerprint/i })).not.toBeInTheDocument();
  });

  test('pays with fingerprint or Face ID instead of the password', async () => {
    rememberDevice(ME, 'cred1');
    api.sendMoney.mockResolvedValue({ transaction: { _id: 't1', amount: 100, category: 'Other', timestamp: Date.now() } });
    await toConfirm();
    fireEvent.click(await screen.findByRole('button', { name: 'Pay ₹100.00 with fingerprint or Face ID' }));
    expect(await screen.findByText('Money transferred successfully!')).toBeInTheDocument();
    const sent = api.sendMoney.mock.calls[0][0];
    expect(sent.biometric).toEqual({ challengeId: 'ch1', response: SIGNED });
    expect(sent.password).toBeUndefined();
  });

  test('turned off on another device: the button goes and the password is used', async () => {
    rememberDevice(ME, 'cred1');
    api.biometricConfirmOptions.mockRejectedValue({ response: { status: 400, data: { error: 'Fingerprint or Face ID is not set up for your account. Use your password.' } } });
    await toConfirm();
    fireEvent.click(await screen.findByRole('button', { name: /with fingerprint or face id/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use your password');
    expect(api.sendMoney).not.toHaveBeenCalled();
    expect(isSetUpHere('me')).toBe(false);
    expect(screen.queryByRole('button', { name: /with fingerprint or face id/i })).not.toBeInTheDocument();
  });
});

test('downloads can be confirmed with fingerprint or Face ID', async () => {
  rememberDevice(ME, 'cred1');
  api.verifyIdentity.mockResolvedValue({ ok: true });
  const transactions = [{ _id: 't1', amount: 250, category: 'Food', timestamp: new Date(2026, 11, 1), senderId: { _id: 'me', name: 'Asha', upiId: 'asha@upi' }, receiverId: { _id: 'r', name: 'Ravi', upiId: 'ravi@upi' } }];
  render(<TransactionHistory transactions={transactions} currentUserId="me" onOpen={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Use fingerprint or Face ID' }));
  await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
  expect(api.verifyIdentity).toHaveBeenCalledWith({ biometric: { challengeId: 'ch1', response: SIGNED } });
});
