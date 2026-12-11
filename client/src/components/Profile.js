import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { changePassword, updateProfile } from '../api';
import { errorMessage } from '../utils';
import { Alert, Avatar, Modal, PasswordInput } from './ui';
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
  const [editing, setEditing] = useState(''); // 'name' or 'password'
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
        <p className="muted">Share your QR code, UPI ID or phone number to receive money.</p>
      </section>
      <section className="card">
        <ul>
          {item('qr', 'My QR code', onMyQr)}
          {item('bell', 'Payment reminders', onReminders)}
          {item('user', 'Edit name', () => setEditing('name'))}
          {item('lock', 'Change password', () => setEditing('password'))}
          {item('tag', 'Manage categories', onManageCategories)}
          {item('chart', 'Spending limits and reports', () => onNavigate('insights'))}
          {item(theme === 'dark' ? 'sun' : 'moon', theme === 'dark' ? 'Light theme' : 'Dark theme', onToggleTheme)}
          {item('logout', 'Log out', onLogout)}
        </ul>
      </section>
      {editing === 'name' && <EditName user={user} onSaved={onUserChange} onClose={() => setEditing('')} />}
      {editing === 'password' && <ChangePassword onClose={() => setEditing('')} />}
    </div>
  );
};

export default Profile;
