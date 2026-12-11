const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();
const { allowedOrigins } = require('./utils/origins');

const app = express();
// Behind a hosting proxy (Render), use the visitor's address rather than the proxy's
if (process.env.RENDER || process.env.TRUST_PROXY) app.set('trust proxy', 1);

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/phonepe', {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('MongoDB Connected to phonepe database successfully!');
    require('./services/autopay').startAutopayScheduler();
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') {
      console.warn('WARNING: money transfers need a MongoDB replica set (or Atlas). This server is standalone, so transfers will fail.');
    }
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  }
};
connectDB();

app.use(express.json()); // For parsing application/json

// CORS: only the PayWise website (and local development) may call the API
const corsOptions = {
  origin: allowedOrigins(),
  credentials: true,
  optionsSuccessStatus: 200
};
app.use(cors(corsOptions));

// Define Routes
// Authentications routes handled by user.js
app.use('/api/auth/biometric', require('./routes/biometric'));
app.use('/api/auth', require('./routes/user'));
// All other core API routes handled by api.js
app.use('/api', require('./routes/api'));

// Simple root route
app.get('/', (req, res) => {
  res.send('PayWise API is running!');
});

// Health check endpoint for Render
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK', message: 'PayWise API is healthy' });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));