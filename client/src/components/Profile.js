import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { changePassword, updateEmail, updateProfile } from '../api';
import { errorMessage } from '../utils';
import { Alert, Avatar, Modal, PasswordInput } from './ui';
import { BiometricSettings } from './Biometric';
import { Icon } from './icons';

const EditName = ({ user, onSaved, onClose }) => {
  const [name, setName] = useState(user.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await updateProfile(name.trim()));
      toast.success('Name updated');
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Edit name" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="display-name">Full name</label>
          <input id="display-name" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} required />
        </div>
        <Alert>{error}</Alert>
        <button type="submit" className="button primary" disabled={busy || !name.trim()}>Save name</button>
      </form>
    </Modal>
  );
};

const EditEmail = ({ user, onSaved, onClose }) => {
  const [email, setEmail] = useState(user.email || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await updateEmail(email.trim(), password));
      toast.success('Email saved');
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={user.email ? 'Change email' : 'Add email'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">If you forget your password, a reset link is sent to this email.</p>
        <div className="field">
          <label htmlFor="recovery-email">Email</label>
          <input id="recovery-email" type="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" autoComplete="email" required />
        </div>
        <PasswordInput id="email-password" label="Your PayWise password" value={password} onChange={setPassword} autoComplete="current-password" />
        <Alert>{error}</Alert>
        <button type="submit" className="button primary" disabled={busy || !email.trim() || !password}>Save email</button>
      </form>
    </Modal>
  );
};

const ChangePassword = ({ onClose }) => {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (next !== confirm) return setError('New passwords do not match.');
    setBusy(true);
    setError('');
    try {
      await changePassword(current, next);
      toast.success('Password changed');
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Change password" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <PasswordInput id="current-password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
        <PasswordInput id="next-password" label="New password" value={next} onChange={setNext} autoComplete="new-password" />
        <PasswordInput id="repeat-password" label="Repeat new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <Alert>{error}</Alert>
        <button type="submit" className="button primary" disabled={busy || !current || !next || !confirm}>Change password</button>
      </form>
    </Modal>
  );
};

const Profile = ({ user, onReminders, onMyQr, onUserChange, theme, onToggleTheme, onManageCategories, onNavigate, onLogout }) => {
  const [editing, setEditing] = useState(''); // 'name', 'email', 'password' or 'biometric'
  const copy = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.info(`${label} copied`);
    } catch {
      toast.info(`Press and hold the ${label.toLowerCase()} to copy it.`);
    }
  };

  const item = (icon, label, onClick) => (
    <li>
      <button type="button" className="menu-item" onClick={onClick}>
        <Icon name={icon} /> <span>{label}</span> <Icon name="next" size={16} />
      </button>
    </li>
  );

  return (
    <div className="narrow">
      <section className="card profile">
        <Avatar name={user.name} />
        <h2>{user.name}</h2>
        <button type="button" className="chip" onClick={() => copy(user.upiId, 'UPI ID')}>{user.upiId} <Icon name="copy" size={14} /></button>
        {user.phone && (
          <button type="button" className="chip" onClick={() => copy(user.phone, 'Phone number')}>{user.phone} <Icon name="copy" size={14} /></button>
        )}
        {user.email && <span className="chip">{user.email}</span>}
        <p className="muted">Share your QR code, UPI ID or phone number to receive money.</p>
      </section>
      <section className="card">
        <ul>
          {item('qr', 'My QR code', onMyQr)}
          {item('bell', 'Reminders and AutoPay', onReminders)}
          {item('user', 'Edit name', () => setEditing('name'))}
          {item('lock', 'Change password', () => setEditing('password'))}
          {item('fingerprint', 'Fingerprint and Face ID', () => setEditing('biometric'))}
          {item('mail', user.email ? 'Recovery email' : 'Add recovery email', () => setEditing('email'))}
          {item('tag', 'Manage categories', onManageCategories)}
          {item('chart', 'Spending limits and reports', () => onNavigate('insights'))}
          {item(theme === 'dark' ? 'sun' : 'moon', theme === 'dark' ? 'Light theme' : 'Dark theme', onToggleTheme)}
          {item('logout', 'Log out', onLogout)}
        </ul>
      </section>
      {editing === 'name' && <EditName user={user} onSaved={onUserChange} onClose={() => setEditing('')} />}
      {editing === 'password' && <ChangePassword onClose={() => setEditing('')} />}
      {editing === 'biometric' && <BiometricSettings user={user} onClose={() => setEditing('')} />}
      {editing === 'email' && <EditEmail user={user} onSaved={onUserChange} onClose={() => setEditing('')} />}
    </div>
  );
};

export default Profile;
