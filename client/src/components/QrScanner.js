import React, { useEffect, useRef, useState } from 'react';
import { parseQrText, readQr } from '../qr';
import { Alert, Modal } from './ui';
import { Icon } from './icons';

const NOT_PAYWISE = "That isn't a PayWise QR code.";

const QrScanner = ({ onFound, onClose }) => {
  // Browsers only offer the live camera on https or localhost
  const canUseCamera = Boolean(navigator.mediaDevices?.getUserMedia);
  const [live, setLive] = useState(canUseCamera);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const video = useRef(null);
  const found = useRef(onFound);
  found.current = onFound;

  useEffect(() => {
    if (!canUseCamera) return undefined;
    let stopped = false;
    let stream;
    let timer;
    const stop = () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (opened) => {
        stream = opened;
        if (stopped) return stop(); // closed while the permission prompt was open
        video.current.srcObject = opened;
        await video.current.play();
        timer = setInterval(() => {
          const el = video.current;
          const text = el && readQr(el, el.videoWidth, el.videoHeight, 800);
          if (!text) return;
          const payee = parseQrText(text);
          if (!payee) return setError(NOT_PAYWISE);
          stop();
          found.current(payee);
        }, 250);
      })
      .catch(() => {
        if (stopped) return;
        setLive(false);
        setError("The camera couldn't be opened. Use a picture of the QR code instead.");
      });
    return stop;
  }, [canUseCamera]);

  const readPicture = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same picture can be chosen again
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const picture = await createImageBitmap(file);
      let text = null;
      // large photos often read better scaled down
      for (const size of [1000, 600, 1600]) {
        text = text || readQr(picture, picture.width, picture.height, size);
      }
      const payee = parseQrText(text);
      if (payee) return found.current(payee);
      setError(text ? NOT_PAYWISE : 'No QR code found in that picture. Try again, closer and in good light.');
    } catch {
      setError("That file couldn't be read as a picture.");
    }
    setBusy(false);
  };

  return (
    <Modal title="Scan QR code" onClose={onClose}>
      <div className="stack">
        {live ? (
          <>
            <div className="viewfinder">
              <video ref={video} muted playsInline aria-label="Camera preview" />
              <span aria-hidden="true" />
            </div>
            <p className="muted center">Point the camera at a PayWise QR code.</p>
          </>
        ) : (
          <p className="muted center">Take a photo of a PayWise QR code, or choose a saved picture of one.</p>
        )}
        <Alert>{error}</Alert>
        {busy && <p className="muted center" role="status">Reading…</p>}
        <div className="button-row">
          {!live && (
            <label className="button primary file-button">
              <Icon name="scan" size={18} /> Take a photo
              <input type="file" accept="image/*" capture="environment" onChange={readPicture} disabled={busy} />
            </label>
          )}
          <label className="button ghost file-button">
            <Icon name="download" size={18} /> Choose picture
            <input type="file" accept="image/*" onChange={readPicture} disabled={busy} aria-label="Choose a picture of a QR code" />
          </label>
        </div>
      </div>
    </Modal>
  );
};

export default QrScanner;
