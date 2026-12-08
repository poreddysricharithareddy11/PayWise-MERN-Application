import React, { useState } from 'react';
import { addCategory, deleteCategory } from '../api';
import { errorMessage } from '../utils';
import { Alert, Modal } from './ui';
import { CategoryIcon } from './icons';

const CategoryManager = ({ userId, categories, onChanged, onClose }) => {
  const [name, setName] = useState('');
  const [confirming, setConfirming] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const custom = categories.filter((c) => c.type === 'custom');

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const add = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    run(async () => {
      await addCategory(userId, { categoryName: name.trim() });
      setName('');
    });
  };

  return (
    <Modal title="Manage categories" onClose={onClose}>
      <form className="inline-form" onSubmit={add}>
        <input aria-label="New category name" placeholder="New category, e.g. Travel" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="button primary" disabled={busy || !name.trim()}>Add</button>
      </form>
      <Alert>{error}</Alert>
      {custom.length === 0 ? (
        <p className="empty">No custom categories yet.</p>
      ) : (
        <ul className="list">
          {custom.map((c) => (
            <li key={c.name} className="category-row">
              <span className="with-icon"><CategoryIcon name={c.name} size={18} /> {c.name}</span>
              {confirming === c.name ? (
                <span>
                  <small>Delete its totals and limit?</small>{' '}
                  <button type="button" className="link danger" disabled={busy} onClick={() => run(() => deleteCategory(userId, c.name))}>Yes, delete</button>
                  <button type="button" className="link" onClick={() => setConfirming('')}>Keep</button>
                </span>
              ) : (
                <button type="button" className="link danger" onClick={() => setConfirming(c.name)}>Delete</button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="muted">Shopping, Groceries, Food, Rent and Other are built in and can't be deleted.</p>
    </Modal>
  );
};

export default CategoryManager;
