const mongoose = require('mongoose');
const {
  REQUEST_STATUS,
  ADMIN_APPROVAL_STATUS,
  SUPPLIER_APPROVAL_STATUS
} = require('../config/constants');

const StockRequestSchema = new mongoose.Schema({
  requestId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  fromPharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Pharmacy',
    required: true,
    index: true // Buyer pharmacy
  },
  toPharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Pharmacy',
    required: true,
    index: true // Supplier pharmacy
  },
  medicineId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Medicine',
    required: true,
    index: true
  },
  requestedQuantity: {
    type: Number,
    required: [true, 'Requested quantity is required'],
    min: [1, 'Quantity must be at least 1']
  },
  agreedUnitPrice: {
    type: Number,
    required: [true, 'Agreed unit price is required'],
    min: [0, 'Unit price cannot be negative']
  },
  status: {
    type: String,
    enum: [...Object.values(REQUEST_STATUS), 'PENDING'],
    default: REQUEST_STATUS.PENDING_ADMIN_APPROVAL,
    index: true
  },
  adminApprovalStatus: {
    type: String,
    enum: Object.values(ADMIN_APPROVAL_STATUS),
    default: ADMIN_APPROVAL_STATUS.PENDING_ADMIN_APPROVAL,
    index: true
  },
  adminReviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  adminReviewedAt: {
    type: Date,
    default: null
  },
  adminRemarks: {
    type: String,
    trim: true,
    default: null
  },
  supplierApprovalStatus: {
    type: String,
    enum: Object.values(SUPPLIER_APPROVAL_STATUS),
    default: SUPPLIER_APPROVAL_STATUS.AWAITING_ADMIN,
    index: true
  },
  notes: {
    type: String,
    trim: true
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
});

StockRequestSchema.index({ status: 1, createdAt: -1 });
StockRequestSchema.index({ adminApprovalStatus: 1, createdAt: -1 });

module.exports = mongoose.model('StockRequest', StockRequestSchema);
