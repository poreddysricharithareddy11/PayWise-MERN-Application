import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

// axios ships ES modules that this Jest setup can't parse
jest.mock('./api', () => ({ setUnauthorizedHandler: () => {} }));

beforeEach(() => localStorage.clear());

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
  fill('UPI ID', 'asha@upi');
  fill('Phone number', '9000000009');
  fill('Password', 'one');
  fill('Confirm password', 'two');
  fireEvent.click(screen.getByRole('button', { name: 'Register' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match.');
});
