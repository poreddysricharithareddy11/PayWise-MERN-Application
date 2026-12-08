import React, { useCallback, useEffect, useState } from 'react';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import Login from './components/Login';
import Register from './components/Register';
import Dashboard from './components/Dashboard';
import SEO from './components/SEO';
import { Icon } from './components/icons';
import { setUnauthorizedHandler } from './api';

// Restore the session after a page refresh
const storedUser = () => {
  try {
    return localStorage.getItem('token') ? JSON.parse(localStorage.getItem('user')) : null;
  } catch {
    return null;
  }
};

const initialTheme = () =>
  localStorage.getItem('theme') ||
  (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

function App() {
  const [user, setUserState] = useState(storedUser);
  const [showRegister, setShowRegister] = useState(false);
  const [registeredId, setRegisteredId] = useState('');
  const [notice, setNotice] = useState('');
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  const setUser = useCallback((next) => {
    if (next) localStorage.setItem('user', JSON.stringify(next));
    else {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      window.history.replaceState(null, '', window.location.pathname);
    }
    setNotice('');
    setUserState(next);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setNotice('Your session expired. Please log in again.');
    });
  }, [setUser]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  const themeButton = (
    <button type="button" className="icon-button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );

  return (
    <>
      <SEO />
      {user ? (
        <Dashboard user={user} onUserChange={setUser} handleLogout={() => setUser(null)} theme={theme} onToggleTheme={toggleTheme} />
      ) : (
        <main className="auth">
          <section className="auth-hero">
            <h1><span className="logo">₹</span> PayWise</h1>
            <p>Send money in seconds and know where it goes.</p>
            <ul>
              <li><Icon name="send" /> See who you're paying before you pay</li>
              <li><Icon name="tag" /> Set spending limits for each category</li>
              <li><Icon name="chart" /> Reports that show where your money goes</li>
            </ul>
          </section>
          <section className="auth-panel">
            <div className="auth-theme">{themeButton}</div>
            <div className="card auth-card">
              {showRegister ? (
                <Register
                  onRegisterSuccess={(upiId) => {
                    setRegisteredId(upiId);
                    setShowRegister(false);
                    toast.success('Registration is successful. Please log in.');
                  }}
                  onSwitchToLogin={() => setShowRegister(false)}
                />
              ) : (
                <Login
                  setUser={setUser}
                  initialIdentifier={registeredId}
                  notice={notice}
                  onSwitchToRegister={() => setShowRegister(true)}
                />
              )}
            </div>
          </section>
        </main>
      )}
      <ToastContainer position="top-right" autoClose={4000} theme={theme} />
    </>
  );
}

export default App;
