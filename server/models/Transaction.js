const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  receiverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true },
  timestamp: { type: Date, default: Date.now },
  category: { type: String, default: 'Other' }, // This field is needed to link transactions to categories
  requestId: { type: String }, // sent by the client so a retried payment is not charged twice
  via: { type: String, enum: ['autopay'] }, // set when AutoPay made the payment, not the user
  messages: [ // Ensure messages are still here if you use chat functionality
    {
      sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      message: String,
      timestamp: { type: Date, default: Date.now },
    },
  ],
});

transactionSchema.index(
  { senderId: 1, requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: 'string' } } }
);

module.exports = mongoose.model('Transaction', transactionSchema);