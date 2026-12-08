import jsQR from 'jsqr';

// A PayWise code holds only the UPI ID and an optional amount.
// The name shown to the payer always comes from the server, never from the code.
const PREFIX = 'paywise://pay?';

export const buildQrText = (upiId, amount) =>
  PREFIX + new URLSearchParams(amount ? { to: upiId, am: amount } : { to: upiId }).toString();

// Returns { upiId, amount } for a PayWise code, or null for anything else
export const parseQrText = (text) => {
  if (typeof text !== 'string' || !text.startsWith(PREFIX)) return null;
  const params = new URLSearchParams(text.slice(PREFIX.length));
  const upiId = (params.get('to') || '').trim();
  if (!upiId.includes('@') || upiId.length > 100) return null;
  const amount = params.get('am') || '';
  return { upiId, amount: /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) > 0 ? amount : '' };
};

// Reads a QR code from a video frame or picture, scaled so its longer side is at most `size`
export const readQr = (source, width, height, size) => {
  if (!width || !height) return null;
  const scale = Math.min(1, size / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(image.data, image.width, image.height)?.data || null;
};
