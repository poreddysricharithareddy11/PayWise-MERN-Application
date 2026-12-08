import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from 'react-toastify';
import { buildQrText } from '../qr';
import { formatMoney } from '../utils';
import { Alert, Modal } from './ui';
import { Icon } from './icons';

const MyQr = ({ user, transactions, onRefresh, onClose }) => {
  const [amount, setAmount] = useState('');
  const [image, setImage] = useState('');
  const before = useRef(new Set(transactions.map((t) => t._id)));
  const valid = /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) > 0;
  const asked = valid ? amount : '';
  const received = transactions.filter((t) => !before.current.has(t._id) && t.receiverId?._id === user.userId);

  useEffect(() => {
    let current = true;
    QRCode.toDataURL(buildQrText(user.upiId, asked), { width: 480, margin: 2 })
      .then((url) => current && setImage(url))
      .catch(() => current && setImage(''));
    return () => { current = false; };
  }, [user.upiId, asked]);

  // someone is probably about to pay, so look for it more often while the code is on screen
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && onRefresh(), 4000);
    return () => clearInterval(timer);
  }, [onRefresh]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(user.upiId);
      toast.info('UPI ID copied');
    } catch {
      toast.info('Press and hold the UPI ID to copy it.');
    }
  };

  return (
    <Modal title="My QR code" onClose={onClose}>
      <div className="stack my-qr">
        {received.map((t) => (
          <Alert key={t._id} tone="success">Received {formatMoney(t.amount)} from {t.senderId?.name || 'someone'}</Alert>
        ))}
        <strong>{user.name}</strong>
        {image ? <img src={image} alt={`PayWise QR code for ${user.upiId}`} /> : <div className="qr-placeholder shimmer" />}
        <span className="muted">{user.upiId}</span>
        <span>{asked ? `Asking for ${formatMoney(asked)}` : 'The payer chooses the amount'}</span>
        <div className="field">
          <label htmlFor="qr-amount">Ask for an amount (optional)</label>
          <input id="qr-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.trim())} placeholder="₹" autoComplete="off" />
          {amount && !valid && <small className="hint error-text">Use a number above zero with at most 2 decimal places.</small>}
        </div>
        <p className="muted">Ask the other person to open PayWise and tap Scan QR.</p>
        <div className="button-row">
          <button type="button" className="button ghost" onClick={copy}><Icon name="copy" size={16} /> Copy UPI ID</button>
          {image && <a className="button primary" href={image} download="paywise-qr.png"><Icon name="download" size={16} /> Save picture</a>}
        </div>
      </div>
    </Modal>
  );
};

export default MyQr;
