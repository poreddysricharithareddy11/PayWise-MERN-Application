import React from 'react';
import { dayLabel, describeTransaction, formatMoney } from '../utils';
import { Avatar, Modal } from './ui';

// Everything that has passed between you and one person, oldest first, like a chat
const PayeeThread = ({ person, transactions, userId, onPay, onOpen, onClose }) => {
  const history = transactions.filter((t) => describeTransaction(t, userId).upiId === person.upiId).reverse();

  return (
    <Modal title={person.name} onClose={onClose}>
      <div className="thread-head">
        <Avatar name={person.name} />
        <span className="muted">{person.upiId}</span>
      </div>
      <ul className="thread">
        {history.map((t) => {
          const { sent } = describeTransaction(t, userId);
          return (
            <li key={t._id} className={sent ? 'mine' : ''}>
              <button type="button" onClick={() => onOpen(t._id)}>
                <small>{sent ? 'You paid' : 'Paid you'}</small>
                <strong>{formatMoney(t.amount)}</strong>
                <small>{dayLabel(t.timestamp)} · {t.category}</small>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="button primary block" onClick={() => onPay({ recipient: person.upiId })}>Pay {person.name}</button>
    </Modal>
  );
};

export default PayeeThread;
