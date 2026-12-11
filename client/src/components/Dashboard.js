import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { getBalance, getReminders, getTransactions, setCategoryLimit } from '../api';
import { errorMessage, formatMoney, withMonthlySpent } from '../utils';
import Home from './Home';
import SendMoneyForm from './SendMoneyForm';
import TransactionHistory from './TransactionHistory';
import TransactionDetails from './TransactionDetails';
import SpendingAnalysis from './SpendingAnalysis';
import CategoryManager from './CategoryManager';
import PayeeThread from './PayeeThread';
import Profile from './Profile';
import QrScanner from './QrScanner';
import MyQr from './MyQr';
import Assistant from './Assistant';
import Calculator from './Calculator';
import Reminders from './Reminders';
import { Alert, Avatar } from './ui';
import { Icon } from './icons';
import { BiometricOffer, BiometricSettings } from './Biometric';

// order matters on phones: the Pay button sits in the middle of the bottom bar
const TABS = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'insights', label: 'Insights', icon: 'chart' },
  { id: 'send', label: 'Pay', icon: 'send' },
  { id: 'history', label: 'History', icon: 'history' },
  { id: 'calculator', label: 'Calculator', icon: 'calc' },
  { id: 'profile', label: 'Profile', icon: 'user' },
];
const tabFromHash = () => {
  const id = window.location.hash.slice(1);
  return TABS.some((t) => t.id === id) ? id : 'home';
};

const Dashboard = ({ user, onUserChange, handleLogout, theme, onToggleTheme }) => {
  const [account, setAccount] = useState(null); // { balance, categories }
  const [transactions, setTransactions] = useState([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(tabFromHash);
  const [payment, setPayment] = useState({ key: 0 }); // what the Pay screen starts with
  const [thread, setThread] = useState(null);
  const [historyCategory, setHistoryCategory] = useState('');
  const [openTxn, setOpenTxn] = useState(null);
  const [managing, setManaging] = useState(false);
  const [qr, setQr] = useState(''); // 'scan' or 'mine'
  const [assistant, setAssistant] = useState(false);
  const [reminders, setReminders] = useState([]);
  const [managingReminders, setManagingReminders] = useState(null); // null, or { prefill }
  const [bioSettings, setBioSettings] = useState(false);
  const [offerKey, setOfferKey] = useState(0); // remounts the suggestion after setting up
  const [chat, setChat] = useState([]); // kept while you are logged in, so closing the assistant doesn't lose it
  const seen = useRef(null); // ids of transactions already shown
  const latestRequest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current;
    try {
      // reminders are optional: an older server without them must not break the app
      // Reminders first: loading them makes any AutoPay payment that is due, so the balance and history below include it
      const nextReminders = await getReminders().catch(() => []);
      const [nextAccount, history] = await Promise.all([getBalance(user.userId), getTransactions(user.userId)]);
      if (request !== latestRequest.current) return; // a newer refresh has already started
      if (seen.current) {
        history
          .filter((t) => !seen.current.has(t._id) && t.receiverId?._id === user.userId)
          .forEach((t) => toast.success(`You received ${formatMoney(t.amount)} from ${t.senderId?.name || 'someone'}`));
        history
          .filter((t) => !seen.current.has(t._id) && t.via === 'autopay' && t.senderId?._id === user.userId)
          .forEach((t) => toast.info(`AutoPay paid ${formatMoney(t.amount)} to ${t.receiverId?.name || 'someone'} for ${t.category}`));
      }
      seen.current = new Set(history.map((t) => t._id));
      setAccount(nextAccount);
      setTransactions(history);
      setReminders(nextReminders);
      setError('');
    } catch (err) {
      if (request === latestRequest.current) setError(errorMessage(err, 'Could not load your account.'));
    }
  }, [user.userId]);

  // Load now, then keep the balance fresh while the page is visible
  useEffect(() => {
    refresh();
    const whenVisible = () => document.visibilityState === 'visible' && refresh();
    const timer = setInterval(whenVisible, 20000);
    window.addEventListener('focus', whenVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', whenVisible);
    };
  }, [refresh]);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = (id) => {
    window.location.hash = id;
    setTab(id);
  };

  const pay = (options = {}) => {
    setPayment((previous) => ({ ...options, key: previous.key + 1 }));
    setThread(null);
    go('send');
  };

  const navigate = (id, category = '') => {
    setHistoryCategory(category);
    go(id);
  };

  const scanned = ({ upiId, amount }) => {
    setQr('');
    pay({ recipient: upiId, amount, amountNote: 'Amount filled in from the QR code. Check it before paying.' });
  };

  // what the limit screens see: this month's spending per category
  const monthly = account && { ...account, categories: withMonthlySpent(account.categories, transactions, user.userId) };

  const payReminder = (r) =>
    pay({ recipient: r.upiId, amount: String(r.amount), category: r.category, amountNote: `Amount filled in from your reminder for ${r.name}.` });

  const applyLimit = async (category, amount) => {
    try {
      await setCategoryLimit(user.userId, category, amount);
      toast.success(amount > 0 ? `${category} limit set to ${formatMoney(amount)}` : `${category} limit removed`);
      await refresh();
      return true;
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save the limit.'));
      return false;
    }
  };

  // one-tap suggestions on Home
  const insightAction = async (action) => {
    if (action.type === 'limit') return applyLimit(action.category, action.amount);
    if (action.type === 'reminder') setManagingReminders({ prefill: action.reminder });
    return false;
  };

  // things the assistant prepares: it never pays or changes anything without your confirmation
  const assistantAction = async (action) => {
    if (action.type === 'limit') return applyLimit(action.category, action.amount);
    setAssistant(false);
    pay({ recipient: action.recipient, amount: action.amount, category: action.category, amountNote: 'Amount filled in from your request to the assistant. Check it before paying.' });
    return true;
  };

  const heading = { home: `Hello, ${user.name.split(' ')[0]}`, insights: 'Reports and insights', send: 'Pay', history: 'History', calculator: 'Calculator', profile: 'Profile' }[tab];

  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <span className="brand"><span className="logo">₹</span> PayWise</span>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`tab tab-${t.id}${tab === t.id ? ' active' : ''}`}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => (t.id === 'send' ? pay() : navigate(t.id))}
          >
            <span className="tab-icon"><Icon name={t.icon} /></span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <div className="main">
        <header className="appbar">
          <button type="button" className="appbar-user" onClick={() => navigate('profile')} aria-label="Open your profile">
            <Avatar name={user.name} />
          </button>
          <div className="appbar-title">
            <h1>{heading}</h1>
            <small>{user.upiId}</small>
          </div>
          <button type="button" className="appbar-button" onClick={() => setQr('scan')} aria-label="Scan QR code">
            <Icon name="scan" />
          </button>
          <button type="button" className="appbar-button" onClick={onToggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <button type="button" className="appbar-button help" onClick={() => setAssistant(true)} aria-label="Ask PayWise assistant">
            <Icon name="help" />
          </button>
        </header>

        <main className="content" key={tab}>
          {error && (
            <Alert>
              {error} <button type="button" className="link" onClick={refresh}>Retry</button>
            </Alert>
          )}

          {!account ? (
            !error && (
              <div className="skeletons" role="status" aria-label="Loading your account">
                <div className="card shimmer tall" />
                <div className="card shimmer" />
                <div className="card shimmer" />
              </div>
            )
          ) : (
            <>
              {tab === 'home' && <BiometricOffer key={offerKey} user={user} onSetUp={() => setBioSettings(true)} />}
              {tab === 'home' && (
                <Home user={user} account={monthly} transactions={transactions} onPay={pay} onScan={() => setQr('scan')} onMyQr={() => setQr('mine')} onAssistant={() => setAssistant(true)} reminders={reminders} onReminders={(prefill) => setManagingReminders({ prefill })} onPayReminder={payReminder} onInsightAction={insightAction} onOpenTransaction={setOpenTxn} onNavigate={navigate} onOpen={setOpenTxn} onThread={setThread} onManageCategories={() => setManaging(true)} />
              )}
              {tab === 'send' && (
                <SendMoneyForm
                  key={payment.key}
                  user={user}
                  account={monthly}
                  transactions={transactions}
                  initialRecipient={payment.recipient}
                  initialAmount={payment.amount}
                  initialAmountNote={payment.amountNote}
                  onScan={() => setQr('scan')}
                  initialCategory={payment.category}
                  mode={payment.mode}
                  onTransactionSuccess={refresh}
                  onManageCategories={() => setManaging(true)}
                  onDone={() => navigate('home')}
                />
              )}
              {tab === 'calculator' && <Calculator onPay={pay} />}
              {tab === 'history' && (
                <TransactionHistory key={historyCategory} initialCategory={historyCategory} transactions={transactions} currentUserId={user.userId} onOpen={setOpenTxn} />
              )}
              {tab === 'insights' && (
                <SpendingAnalysis
                  userId={user.userId}
                  categories={monthly.categories}
                  transactions={transactions}
                  onChanged={refresh}
                  onManageCategories={() => setManaging(true)}
                  onViewCategory={(category) => navigate('history', category)}
                />
              )}
              {tab === 'profile' && (
                <Profile user={user} onReminders={() => setManagingReminders({})} onMyQr={() => setQr('mine')} onUserChange={onUserChange} theme={theme} onToggleTheme={onToggleTheme} onManageCategories={() => setManaging(true)} onNavigate={navigate} onLogout={handleLogout} />
              )}
            </>
          )}
        </main>
      </div>

      {thread && !openTxn && (
        <PayeeThread person={thread} transactions={transactions} userId={user.userId} onPay={pay} onOpen={setOpenTxn} onClose={() => setThread(null)} />
      )}
      {openTxn && (
        <TransactionDetails
          id={openTxn}
          userId={user.userId}
          onClose={() => setOpenTxn(null)}
          onPayAgain={(upiId) => { setOpenTxn(null); pay({ recipient: upiId }); }}
        />
      )}
      {assistant && monthly && (
        <Assistant
          data={{ transactions, userId: user.userId, categories: monthly.categories, balance: monthly.balance }}
          messages={chat}
          onMessages={setChat}
          onOpenTransaction={(id) => { setAssistant(false); setOpenTxn(id); }}
          onAction={assistantAction}
          onClose={() => setAssistant(false)}
        />
      )}
      {qr === 'scan' && <QrScanner onFound={scanned} onClose={() => setQr('')} />}
      {bioSettings && <BiometricSettings user={user} onClose={() => { setBioSettings(false); setOfferKey((k) => k + 1); }} />}
      {qr === 'mine' && <MyQr user={user} transactions={transactions} onRefresh={refresh} onClose={() => setQr('')} />}
      {managingReminders && monthly && (
        <Reminders
          reminders={reminders}
          transactions={transactions}
          userId={user.userId}
          categories={monthly.categories}
          prefill={managingReminders.prefill}
          onChanged={refresh}
          onClose={() => setManagingReminders(null)}
        />
      )}
      {managing && account && (
        <CategoryManager userId={user.userId} categories={account.categories} onChanged={refresh} onClose={() => setManaging(false)} />
      )}
    </div>
  );
};

export default Dashboard;
