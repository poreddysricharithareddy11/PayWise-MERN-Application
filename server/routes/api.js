// server/routes/api.js
const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const auth = require('../middleware/auth');
const { passwordAttempts, lookups } = require('../middleware/limits');
const mongoose = require('mongoose');

// Predefined categories that are always available and cannot be deleted
const PREDEFINED_CATEGORIES = ['Shopping', 'Groceries', 'Food', 'Rent', 'Other'];

// Case-insensitive exact match for a category name
const exactName = (name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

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

// --- Helper function to find or create category in a user's categories array ---
// This function ensures that if a category doesn't exist for a user, it's added
// with default values. It also handles setting the 'type' correctly.
const findOrCreateCategory = (user, categoryName, isPredefined) => {
  let category = user.categories.find(cat => cat.name.toLowerCase() === categoryName.toLowerCase());

  if (!category) {
    // If category doesn't exist, create it.
    // New categories (custom or predefined upon first use) start with 0 spent/received and 0 limit.
    category = {
      name: categoryName,
      spent: 0,
      received: 0,
      type: isPredefined ? 'predefined' : 'custom',
      limit: 0
    };
    user.categories.push(category);
  }
  return category;
};

// @route GET /api/lookup?identifier=
// @desc Show who a UPI ID or phone number belongs to, before paying
// @access Private
router.get('/lookup', auth, async (req, res) => {
  const { identifier } = req.query;
  if (typeof identifier !== 'string' || !identifier.trim()) {
    return res.status(400).json({ error: 'Enter a UPI ID or phone number.' });
  }
  if (!lookups.allow(req.user.id, res)) return;
  try {
    const user = await findByIdentifier(identifier.trim()).select('name upiId');
    if (!user) return res.status(404).json({ error: 'No PayWise account found for that UPI ID or phone number.' });
    if (user.id === req.user.id) return res.status(400).json({ error: 'You cannot send money to yourself.' });
    res.json({ name: user.name, upiId: user.upiId });
  } catch (err) {
    console.error('Lookup failed:', err.message);
    res.status(500).json({ error: 'Could not look up that account.' });
  }
});

// @route GET /api/balance/:id
// @desc Get user balance and categories
// @access Private (via auth middleware)
router.get('/balance/:id', auth, async (req, res) => {
  try {
    // Ensure the authenticated user matches the requested user ID
    if (req.user.id !== req.params.id) {
      return res.status(403).json({ msg: 'Not authorized to view this balance.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Return both balance and the user's categories array
    res.json({ balance: user.balance, categories: user.categories });
  } catch (err) {
    console.error('Server error fetching balance or categories:', err);
    res.status(500).json({ error: 'Server error fetching balance or categories.' });
  }
});

// @route POST /api/send
// @desc Transfer money between users (monthly limit warnings are worked out by the app)
// @access Private (via auth middleware)
router.post('/send', auth, async (req, res) => {
  const { senderId, receiverIdentifier, password, category, requestId } = req.body;
  // Always do arithmetic on a number: a string amount would be concatenated onto balances
  const amount = Number(req.body.amount);

  try {
    // Authorization check: Ensure the senderId in the request body matches the authenticated user's ID
    if (req.user.id !== senderId) {
      return res.status(403).json({ msg: 'Not authorized to perform this transfer.' });
    }

    if (typeof receiverIdentifier !== 'string' || !receiverIdentifier || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Receiver and password are required.' });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Transfer amount must be a positive number.' });
    }
    if (toMoney(amount) !== amount) {
      return res.status(400).json({ error: 'Amount can have at most 2 decimal places.' });
    }
    if ((category !== undefined && typeof category !== 'string') || (requestId !== undefined && (typeof requestId !== 'string' || requestId.length > 64))) {
      return res.status(400).json({ error: 'Invalid payment details.' });
    }

    const sender = await User.findById(senderId);
    if (!sender) return res.status(404).json({ error: 'Sender not found' });

    // Password verification
    if (!passwordAttempts.allow(`user:${req.user.id}`, res)) return;
    const isPasswordMatch = await sender.matchPassword(password);
    if (!isPasswordMatch) return res.status(403).json({ error: 'Incorrect password' });
    passwordAttempts.reset(`user:${req.user.id}`);

    // Balance check, debit, credit and history record commit together or not at all.
    // If another transfer touches the same account first, MongoDB aborts and the callback re-runs.
    let result;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        // Re-read inside the transaction so the balance is current, including on a retry
        const sender = await User.findById(senderId).session(session);
        const receiver = await findByIdentifier(receiverIdentifier).session(session);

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

        // Perform the money transfer
        sender.balance = toMoney(sender.balance - amount);
        receiver.balance = toMoney(receiver.balance + amount);

        // Update sender's category spending
        const senderCategory = findOrCreateCategory(sender, actualCategoryName, isCategoryPredefined);
        senderCategory.spent = toMoney(senderCategory.spent + amount);
        sender.markModified('categories'); // Mark categories array as modified for Mongoose to save changes

        // Update receiver's category receiving
        const receiverCategory = findOrCreateCategory(receiver, actualCategoryName, isCategoryPredefined);
        receiverCategory.received = toMoney(receiverCategory.received + amount);
        receiver.markModified('categories'); // Mark categories array as modified

        // Save updated user documents
        await sender.save();
        await receiver.save();

        // Create transaction record
        const [transaction] = await Transaction.create([{
          senderId: sender._id,
          receiverId: receiver._id,
          amount,
          category: actualCategoryName,
          requestId,
          timestamp: new Date()
        }], { session });

        result = { transaction };
      });
    } finally {
      await session.endSession();
    }

    res.json({ message: 'Transaction successful', ...result });
  } catch (err) {
    if (err instanceof TransferError) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('Transaction failed:', err);
    // Provide a more specific error message if it's a known error type
    if (err.name === 'ValidationError') {
        return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: 'Transaction failed due to server error.' });
  }
});

// @route GET /api/transactions/history/:userId
// @desc Get all transactions (sent and received) for a specific user
// @access Private (via auth middleware)
router.get('/transactions/history/:userId', auth, async (req, res) => {
  try {
    if (req.user.id !== req.params.userId) {
      return res.status(403).json({ msg: 'Not authorized to view these transactions.' });
    }

    const transactions = await Transaction.find({
      $or: [{ senderId: req.params.userId }, { receiverId: req.params.userId }],
    })
      .populate('senderId', 'name upiId')
      .populate('receiverId', 'name upiId')
      .sort({ timestamp: -1 });

    res.json(transactions);
  } catch (err) {
    console.error('Server error fetching transaction history:', err);
    res.status(500).json({ error: 'Error fetching history' });
  }
});

// @route POST /api/transactions/message/:id
// @desc Add a message to a transaction
// @access Private (via auth middleware)
router.post('/transactions/message/:id', auth, async (req, res) => {
  const { senderId, message } = req.body;
  try {
    const txn = await Transaction.findById(req.params.id);
    if (!txn) return res.status(404).json({ error: 'Transaction not found' });

    if (req.user.id !== senderId || (!txn.senderId.equals(senderId) && !txn.receiverId.equals(senderId))) {
      return res.status(403).json({ msg: 'Not authorized to send message for this transaction.' });
    }

    const text = typeof message === 'string' ? message.trim() : '';
    if (!text || text.length > 300) {
      return res.status(400).json({ error: 'Message must be 1 to 300 characters.' });
    }

    txn.messages.push({ sender: senderId, message: text, timestamp: new Date() });
    await txn.save();

    const populated = await Transaction.findById(req.params.id)
      .populate('senderId', 'name upiId')
      .populate('receiverId', 'name upiId')
      .populate('messages.sender', 'name upiId');

    res.json(populated);
  } catch (err) {
    console.error('Server error adding message to transaction:', err);
    res.status(500).json({ error: 'Could not send message' });
  }
});

// @route GET /api/transactions/:id
// @desc Get details of a single transaction
// @access Private (via auth middleware)
router.get('/transactions/:id', auth, async (req, res) => {
  try {
    const transaction = await Transaction.findById(req.params.id)
      .populate('senderId', 'name upiId')
      .populate('receiverId', 'name upiId')
      .populate('messages.sender', 'name upiId');
    if (!transaction) return res.status(404).json({ error: 'Transaction not found' });

    // Ensure the authenticated user is either the sender or receiver of the transaction
    if (req.user.id !== transaction.senderId._id.toString() && req.user.id !== transaction.receiverId._id.toString()) {
      return res.status(403).json({ msg: 'Not authorized to view this transaction.' });
    }

    res.json(transaction);
  } catch (err) {
    console.error('Server error fetching single transaction:', err);
    res.status(500).json({ error: 'Error fetching transaction' });
  }
});

// @route GET /api/categories/:userId
// @desc Get user's custom and default categories with limits
// @access Private
router.get('/categories/:userId', auth, async (req, res) => {
  try {
    if (req.user.id !== req.params.userId) {
      return res.status(403).json({ msg: 'Not authorized to access these categories.' });
    }

    const user = await User.findById(req.params.userId).select('categories');
    if (!user) {
      return res.status(404).json({ msg: 'User not found.' });
    }
    res.json(user.categories);

  } catch (err) {
    console.error('Server Error fetching categories:', err.message);
    res.status(500).json({ msg: 'Server Error fetching categories.' });
  }
});

// @route POST /api/categories/:userId
// @desc Add a new custom category for the user
// @access Private
router.post('/categories/:userId', auth, async (req, res) => { // Path changed to just /:userId
  const { categoryName } = req.body;

  try {
    if (req.user.id !== req.params.userId) {
      return res.status(403).json({ msg: 'Not authorized to add categories for this user.' });
    }

    const name = typeof categoryName === 'string' ? categoryName.trim() : '';
    if (!name) {
      return res.status(400).json({ msg: 'Category name cannot be empty.' });
    }
    if (name.length > 30) {
      return res.status(400).json({ msg: 'Category name can be at most 30 characters.' });
    }

    // Only pushes if no category with this name (any case) exists
    const user = await User.findOneAndUpdate(
      { _id: req.params.userId, 'categories.name': { $not: exactName(name) } },
      { $push: { categories: { name, spent: 0, received: 0, type: 'custom', limit: 0 } } },
      { new: true }
    );
    if (!user) {
      return res.status(400).json({ msg: 'Category with this name already exists for you.' });
    }

    res.status(201).json(user.categories);
  } catch (err) {
    console.error('Server Error adding category:', err.message);
    res.status(500).json({ msg: 'Server Error adding category.' });
  }
});

// @route DELETE /api/categories/:userId/:categoryName
// @desc Delete a custom category for the user
// @access Private
router.delete('/categories/:userId/:categoryName', auth, async (req, res) => { // Path changed to just /:categoryName
  const { categoryName } = req.params;

  try {
    if (req.user.id !== req.params.userId) {
      return res.status(403).json({ msg: 'Not authorized to delete categories for this user.' });
    }

    if (PREDEFINED_CATEGORIES.some(p => p.toLowerCase() === categoryName.toLowerCase())) {
      return res.status(400).json({ msg: 'Built-in categories cannot be deleted.' });
    }

    const user = await User.findByIdAndUpdate(
      req.params.userId,
      { $pull: { categories: { name: exactName(categoryName) } } },
      { new: true }
    );
    if (!user) {
      return res.status(404).json({ msg: 'User not found.' });
    }

    res.json(user.categories);
  } catch (err) {
    console.error('Server Error deleting category:', err.message);
    res.status(500).json({ msg: 'Server Error deleting category.' });
  }
});

// @route PUT /api/categories/:userId/:categoryName/set-limit
// @desc Set/Update spending limit for a specific category
// @access Private
router.put('/categories/:userId/:categoryName/set-limit', auth, async (req, res) => { // Path adjusted for clarity
  const { categoryName } = req.params;
  const { limit } = req.body;

  try {
    if (req.user.id !== req.params.userId) {
      return res.status(403).json({ msg: 'Not authorized to set limits for this user.' });
    }

    const newLimit = Number(limit);
    if (limit === '' || !Number.isFinite(newLimit) || newLimit < 0) {
      return res.status(400).json({ msg: 'Limit must be a non-negative number.' });
    }

    const user = await User.findOneAndUpdate(
      { _id: req.params.userId, 'categories.name': exactName(categoryName) },
      { $set: { 'categories.$.limit': toMoney(newLimit) } },
      { new: true }
    );
    if (!user) {
      return res.status(404).json({ msg: 'Category not found for this user.' });
    }

    res.json(user.categories);
  } catch (err) {
    console.error('Server Error setting category limit:', err.message);
    res.status(500).json({ msg: 'Server Error setting category limit.' });
  }
});


// @route GET /api/analysis/:userId
// @desc Get spending and receiving data by category for a user
// @access Private
router.get('/analysis/:userId', auth, async (req, res) => {
  try {
    if (req.user.id !== req.params.userId) {
      return res.status(403).json({ msg: 'Not authorized to access this analysis.' });
    }

    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Filter categories to include only those with activity or predefined with a limit
    const analysis = user.categories
      .filter(cat => cat.spent > 0 || cat.received > 0 || (PREDEFINED_CATEGORIES.includes(cat.name) && cat.limit > 0))
      .map(cat => ({
        name: cat.name,
        spent: cat.spent,
        received: cat.received,
        type: cat.type,
        limit: cat.limit,
      }));

    res.json(analysis);
  } catch (err) {
    console.error('Server error fetching analysis:', err);
    res.status(500).json({ error: 'Error fetching analysis' });
  }
});

// @route GET /api/analytics/:userId/monthly-spending
// @desc Get monthly spending data by category for charts including limits
// @access Private (requires authentication)
router.get('/analytics/:userId/monthly-spending', auth, async (req, res) => {
    try {
        if (req.user.id !== req.params.userId) {
            return res.status(403).json({ msg: 'Not authorized to access this data.' });
        }

        const userId = new mongoose.Types.ObjectId(req.params.userId);

        const pipeline = [
            {
                $match: {
                    senderId: userId, // Only consider money sent by the user for spending analysis
                },
            },
            {
                $group: {
                    _id: {
                        year: { $year: '$timestamp' },
                        month: { $month: '$timestamp' },
                        category: '$category',
                    },
                    totalSpent: { $sum: '$amount' },
                },
            },
            {
                $group: {
                    _id: {
                        year: '$_id.year',
                        month: '$_id.month',
                    },
                    monthlyTotal: { $sum: '$totalSpent' },
                    categories: {
                        $push: {
                            category: '$_id.category',
                            amount: '$totalSpent',
                        },
                    },
                },
            },
            {
                $sort: {
                    '_id.year': 1,
                    '_id.month': 1,
                },
            },
            {
                $project: {
                    _id: 0,
                    year: '$_id.year',
                    month: '$_id.month',
                    monthlyTotal: 1,
                    categories: 1,
                },
            },
        ];

        const spendingData = await Transaction.aggregate(pipeline);

        const monthNames = [
            'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'
        ];

        const formattedSpendingData = spendingData.map(data => {
            return {
                ...data,
                monthName: monthNames[data.month - 1],
            };
        });

        res.json(formattedSpendingData);
    } catch (err) {
        console.error('Server error during analytics data fetching:', err.message);
        res.status(500).json({ msg: 'Server Error fetching analytics data.' });
    }
});

// @route GET /api/reminders
// @desc The user's monthly payment reminders, with the payee's current name
// @access Private
router.get('/reminders', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('reminders');
    if (!user) return res.status(404).json({ error: 'User not found' });
    const payees = await User.find({ upiId: { $in: user.reminders.map((r) => r.upiId) } }).select('name upiId');
    const names = new Map(payees.map((p) => [p.upiId, p.name]));
    res.json(user.reminders.map((r) => ({ _id: r._id, upiId: r.upiId, name: names.get(r.upiId) || r.upiId, amount: r.amount, category: r.category, day: r.day })));
  } catch (err) {
    console.error('Server error fetching reminders:', err.message);
    res.status(500).json({ error: 'Could not load your reminders.' });
  }
});

// @route POST /api/reminders
// @desc Add a monthly payment reminder
// @access Private
router.post('/reminders', auth, async (req, res) => {
  const { upiId, category } = req.body;
  const amount = Number(req.body.amount);
  const day = Number(req.body.day);
  try {
    if (typeof upiId !== 'string' || !upiId.trim()) return res.status(400).json({ error: 'Choose who to pay.' });
    if (!Number.isFinite(amount) || amount <= 0 || toMoney(amount) !== amount) {
      return res.status(400).json({ error: 'Amount must be more than zero, with at most 2 decimal places.' });
    }
    if (!Number.isInteger(day) || day < 1 || day > 28) return res.status(400).json({ error: 'Choose a day between 1 and 28.' });
    if (category !== undefined && (typeof category !== 'string' || category.length > 30)) return res.status(400).json({ error: 'Invalid category.' });

    const payee = await findByIdentifier(upiId.trim());
    if (!payee) return res.status(404).json({ error: 'No PayWise account found for that UPI ID or phone number.' });
    if (payee.id === req.user.id) return res.status(400).json({ error: 'You cannot set a reminder to pay yourself.' });

    // at most 20 reminders, and one per payee and day
    const user = await User.findOneAndUpdate(
      {
        _id: req.user.id,
        'reminders.19': { $exists: false },
        reminders: { $not: { $elemMatch: { upiId: payee.upiId, day } } },
      },
      { $push: { reminders: { upiId: payee.upiId, amount, category: (category || 'Other').trim() || 'Other', day } } },
      { new: true }
    );
    if (!user) return res.status(400).json({ error: 'You already have a reminder for that person on that day, or 20 reminders in total.' });
    const added = user.reminders[user.reminders.length - 1];
    res.status(201).json({ _id: added._id, upiId: added.upiId, name: payee.name, amount: added.amount, category: added.category, day: added.day });
  } catch (err) {
    console.error('Server error adding reminder:', err.message);
    res.status(500).json({ error: 'Could not save the reminder.' });
  }
});

// @route DELETE /api/reminders/:id
// @desc Remove one of the user's reminders
// @access Private
router.delete('/reminders/:id', auth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Reminder not found.' });
    const user = await User.findOneAndUpdate(
      { _id: req.user.id, 'reminders._id': req.params.id },
      { $pull: { reminders: { _id: req.params.id } } }
    );
    if (!user) return res.status(404).json({ error: 'Reminder not found.' });
    res.json({ message: 'Reminder removed' });
  } catch (err) {
    console.error('Server error removing reminder:', err.message);
    res.status(500).json({ error: 'Could not remove the reminder.' });
  }
});

module.exports = router;
