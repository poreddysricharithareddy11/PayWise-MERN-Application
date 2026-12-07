import { render, screen } from '@testing-library/react';
import App from './App';

// axios ships ES modules that this Jest setup can't parse
jest.mock('./api', () => ({}));

test('renders the login screen without a default password hint', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument();
  expect(screen.queryByText(/default password/i)).not.toBeInTheDocument();
});
