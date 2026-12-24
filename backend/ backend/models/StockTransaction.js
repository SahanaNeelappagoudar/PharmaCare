const mongoose = require('mongoose');
const { TRANSACTION_STATUS } = require('../config/constants');

const BatchAllocationSchema = new mongoose.Schema({
  batchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StockBatch',
    required: true
  },
  batchNumber: {
    type: String,
    required: true
  },
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  expiryDate: {
    type: Date,
    required: true
  },
  unitPrice: {
    type: Number,
    required: true,
    min: 0
  }
}, { _id: false });

const StockTransactionSchema = new mongoose.Schema({
  transactionId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  requestId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StockRequest',
    required: true,
    index: true
  },
  fromPharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Pharmacy',
    required: true,
    index: true // Supplier
  },
  toPharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Pharmacy',
    required: true,
    index: true // Buyer
  },
  medicineId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Medicine',
    required: true,
    index: true
  },
  batchDetails: [BatchAllocationSchema],
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  unitPrice: {
    type: Number,
    required: true,
    min: 0
  },
  totalAmount: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: Object.values(TRANSACTION_STATUS),
    default: TRANSACTION_STATUS.ACCEPTED,
    index: true
  },
  financialPostingStatus: {
    type: String,
    enum: ['PENDING', 'POSTED', 'FAILED', 'CANCELLED'],
    default: 'PENDING',
    index: true
  },
  failureReason: {
    type: String,
    trim: true,
    default: null
  },
  dispatchedAt: {
    type: Date
  },
  receivedAt: {
    type: Date
  },
  completedAt: {
    type: Date
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
});

// Prevent silently deleting transactions
const rejectTxDelete = function (next) {
  return next(new Error('Stock transactions cannot be deleted for audit compliance.'));
};

StockTransactionSchema.pre('deleteOne', rejectTxDelete);
StockTransactionSchema.pre('findOneAndDelete', rejectTxDelete);

module.exports = mongoose.model('StockTransaction', StockTransactionSchema);
