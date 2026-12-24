const mongoose = require('mongoose');
const { MOVEMENT_TYPE } = require('../config/constants');

const StockLedgerSchema = new mongoose.Schema({
  entryId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  transactionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StockTransaction',
    required: true,
    index: true
  },
  pharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Pharmacy',
    required: true,
    index: true
  },
  batchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'StockBatch',
    required: true
  },
  medicineId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Medicine',
    required: true
  },
  movementType: {
    type: String,
    enum: Object.values(MOVEMENT_TYPE),
    required: true
  },
  quantity: {
    type: Number,
    required: true,
    min: [1, 'Quantity must be at least 1']
  },
  notes: {
    type: String,
    trim: true
  },
  timestamp: {
    type: Date,
    default: Date.now,
    index: true
  }
});

module.exports = mongoose.model('StockLedger', StockLedgerSchema);

