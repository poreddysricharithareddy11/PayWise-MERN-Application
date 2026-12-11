// Websites allowed to call the API (CORS) and to use fingerprint / Face ID with it
const LAN_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}):\d+$/;

const allowedOrigins = () => [
  // Local testing from a phone: ALLOW_LAN=true also accepts pages served from private network addresses
  ...(process.env.ALLOW_LAN === 'true' ? [LAN_ORIGIN] : []),
  'http://localhost:3000', // Local development
  'https://pay-wise-mern-application.vercel.app',
  process.env.FRONTEND_URL,
].filter(Boolean);

const isAllowedOrigin = (origin) =>
  typeof origin === 'string' && allowedOrigins().some((o) => (o instanceof RegExp ? o.test(origin) : o.replace(/\/+$/, '') === origin));

module.exports = { allowedOrigins, isAllowedOrigin };
