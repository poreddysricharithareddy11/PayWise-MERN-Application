const jwt = require('jsonwebtoken');

// The login token the app sends with every request (1 hour)
const issueToken = (user) =>
  new Promise((resolve, reject) => {
    const payload = { user: { id: user.id, name: user.name, upiId: user.upiId, phone: user.phone } };
    jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' }, (err, token) => (err ? reject(err) : resolve(token)));
  });

module.exports = { issueToken };
