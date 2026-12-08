import React, { useEffect, useState } from 'react';
import { addTransactionMessage, getSingleTransaction } from '../api';
import { describeTransaction, errorMessage, formatMoney } from '../utils';
import { Alert, Modal } from './ui';

const TransactionDetails = ({ id, userId, onClose, onPayAgain }) => {
  const [txn, setTxn] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getSingleTransaction(id)
      .then((result) => active && setTxn(result))
      .catch((err) => active && setError(errorMessage(err, 'Could not load this transaction.')));
    return () => { active = false; };
  }, [id]);

  const send = async (e) => {
    e.preventDefault();
    if (!message.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      setTxn(await addTransactionMessage(id, userId, message.trim()));
      setMessage('');
    } catch (err) {
      setError(errorMessage(err, 'Could not send the message.'));
    } finally {
      setBusy(false);
    }
  };

  const view = txn && describeTransaction(txn, userId);

  return (
    <Modal title="Transaction details" onClose={onClose}>
      <Alert>{error}</Alert>
      {!txn ? (
        !error && <p role="status" className="muted">Loading…</p>
      ) : (
        <>
          <p className={`big center ${view.sent ? 'out' : 'in'}`}>{view.sent ? '−' : '+'}{formatMoney(txn.amount)}</p>
          <dl>
            <dt>{view.sent ? 'To' : 'From'}</dt><dd>{view.name} <span className="muted">{view.upiId}</span></dd>
            <dt>Category</dt><dd>{txn.category}</dd>
            <dt>Date</dt><dd>{new Date(txn.timestamp).toLocaleString('en-IN')}</dd>
            <dt>Reference</dt><dd className="mono">{txn._id}</dd>
          </dl>
          {view.sent && view.upiId && (
            <button type="button" className="button ghost" onClick={() => onPayAgain(view.upiId)}>Pay again</button>
          )}

          <h3>Messages</h3>
          {txn.messages.length === 0 && <p className="muted">No messages yet. Say what this was for.</p>}
          <ul className="messages">
            {txn.messages.map((m, i) => (
              <li key={m._id || i} className={m.sender?._id === userId ? 'mine' : ''}>
                <span>{m.message}</span>
                <small>{m.sender?.name || 'Unknown'} · {new Date(m.timestamp).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small>
              </li>
            ))}
          </ul>
          <form className="inline-form" onSubmit={send}>
            <input aria-label="Message" placeholder="Write a message" maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} />
            <button type="submit" className="button primary" disabled={busy || !message.trim()}>Send</button>
          </form>
        </>
      )}
    </Modal>
  );
};

export default TransactionDetails;
