// Moving money between two accounts. Used by normal payments (/api/send) and by AutoPay.
const mongoose = require('mongoose');
const User = require('../models/User');
const Transaction = require('../models/Transaction');

// Predefined categories that are always available and cannot be deleted
const PREDEFINED_CATEGORIES = ['Shopping', 'Groceries', 'Food', 'Rent', 'Other'];

// A rejected transfer: thrown inside the database transaction so it is rolled back
class TransferError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Money is stored as rupees; round after arithmetic so paise don't drift (0.1 + 0.2)
const toMoney = (n) => Math.round(n * 100) / 100;

const findByIdentifier = (identifier) =>
  User.findOne(identifier.includes('@') ? { upiId: identifier } : { phone: identifier });

// Finds the user's category by name (any case), adding it with zero totals if it is new
const findOrCreateCategory = (user, categoryName, isPredefined) => {
  let category = user.categories.find((cat) => cat.name.toLowerCase() === categoryName.toLowerCase());
  if (!category) {
    category = { name: categoryName, spent: 0, received: 0, type: isPredefined ? 'predefined' : 'custom', limit: 0 };
    user.categories.push(category);
  }
  return category;
};

// Balance check, debit, credit and history record commit together or not at all.
// If another transfer touches the same account first, MongoDB aborts and the callback re-runs.
// The caller checks who is allowed to pay (password, or an AutoPay the user authorised).
// Returns { transaction, duplicate? }; throws TransferError for a refused payment.
async function transfer({ senderId, receiverIdentifier, amount, category, requestId, via }) {
  let result;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // Re-read inside the transaction so the balance is current, including on a retry
      const sender = await User.findById(senderId).session(session);
      const receiver = await findByIdentifier(receiverIdentifier).session(session);
      if (!sender) throw new TransferError(404, 'Sender not found');

      // Already processed this payment request? Return the original instead of paying again
      if (requestId) {
        const previous = await Transaction.findOne({ senderId, requestId }).session(session);
        if (previous) {
          if (previous.amount !== amount || !receiver || !previous.receiverId.equals(receiver._id)) {
            throw new TransferError(409, 'This payment request was already used. Please start again.');
          }
          result = { transaction: previous, duplicate: true };
          return;
        }
      }

      if (!receiver) throw new TransferError(404, 'Receiver not found.');
      if (sender.balance < amount) throw new TransferError(400, 'Insufficient funds.');
      if (sender._id.equals(receiver._id)) throw new TransferError(400, 'Cannot send money to yourself.');

      const actualCategoryName = (category && category.trim()) || 'Other';
      const isCategoryPredefined = PREDEFINED_CATEGORIES.includes(actualCategoryName);

      sender.balance = toMoney(sender.balance - amount);
      receiver.balance = toMoney(receiver.balance + amount);

      const senderCategory = findOrCreateCategory(sender, actualCategoryName, isCategoryPredefined);
      senderCategory.spent = toMoney(senderCategory.spent + amount);
      sender.markModified('categories');

      const receiverCategory = findOrCreateCategory(receiver, actualCategoryName, isCategoryPredefined);
      receiverCategory.received = toMoney(receiverCategory.received + amount);
      receiver.markModified('categories');

      await sender.save();
      await receiver.save();

      const [transaction] = await Transaction.create([{
        senderId: sender._id,
        receiverId: receiver._id,
        amount,
        category: actualCategoryName,
        requestId,
        ...(via && { via }),
        timestamp: new Date(),
      }], { session });

      result = { transaction };
    });
  } finally {
    await session.endSession();
  }
  return result;
}

module.exports = { PREDEFINED_CATEGORIES, TransferError, toMoney, findByIdentifier, findOrCreateCategory, transfer };
