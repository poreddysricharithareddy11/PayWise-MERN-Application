import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { buildQrText, parseQrText } from './qr';

// the test environment lacks this; every browser has it
global.TextEncoder = require('util').TextEncoder;

// draw the code as pixels and read it back with the same decoder the scanner uses
const scan = (text) => {
  const { modules } = QRCode.create(text);
  const scale = 4;
  const side = (modules.size + 8) * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const column = Math.floor(x / scale) - 4;
      const row = Math.floor(y / scale) - 4;
      if (column >= 0 && row >= 0 && column < modules.size && row < modules.size && modules.get(row, column)) {
        pixels.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
      }
    }
  }
  return jsQR(pixels, side, side)?.data;
};

test('a generated code reads back as the same payee and amount', () => {
  expect(parseQrText(scan(buildQrText('asha.rao+1@upi', '250.50')))).toEqual({ upiId: 'asha.rao+1@upi', amount: '250.50' });
  expect(parseQrText(scan(buildQrText('ravi@upi')))).toEqual({ upiId: 'ravi@upi', amount: '' });
});

test('other codes are refused and bad amounts ignored', () => {
  ['https://example.com', 'upi://pay?pa=x@bank', 'paywise://pay?to=no-at-sign', '', null].forEach((text) => expect(parseQrText(text)).toBeNull());
  ['-5', '0', '1e9', '1.234'].forEach((am) => expect(parseQrText(`paywise://pay?to=a@upi&am=${am}`).amount).toBe(''));
});
