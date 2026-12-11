const createLimiter = require('./rateLimit');
const minutes = 60 * 1000;

module.exports = {
  passwordAttempts: createLimiter({ max: 25, windowMs: 15 * minutes, message: 'Too many password attempts. Please wait 15 minutes and try again.' }),
  resetRequests: createLimiter({ max: 5, windowMs: 15 * minutes, message: 'Too many reset requests. Please wait 15 minutes and try again.' }),
  lookups: createLimiter({ max: 60, windowMs: minutes, message: 'Too many lookups. Please wait a minute.' }),
};
