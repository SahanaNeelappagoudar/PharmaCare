const mongoose = require('mongoose');
const { VERIFICATION_STATUS, ACCOUNT_STATUS } = require('../config/constants');

const LicenseDocumentSchema = new mongoose.Schema({
  docId: {
    type: String,
    required: true
  },
  originalName: {
    type: String,
    required: true,
    trim: true
  },
  storedFileName: {
    type: String,
    required: true
  },
  mimeType: {
    type: String,
    required: true
  },
  sizeBytes: {
    type: Number,
    required: true,
    min: 1
  },
  documentType: {
    type: String,
    default: 'DRUG_LICENSE',
    trim: true
  },
  uploadedAt: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const PharmacySchema = new mongoose.Schema({
  pharmacyId: {
    type: String,
    required: true,
    unique: true,
    index: true,
    trim: true
  },
  pharmacyName: {
    type: String,
    required: [true, 'Pharmacy name is required'],
    trim: true
  },
  ownerName: {
    type: String,
    required: [true, 'Owner name is required'],
    trim: true
  },
  licenseNumber: {
    type: String,
    required: [true, 'Drug license number is required'],
    unique: true,
    trim: true,
    uppercase: true
  },
  address: {
    type: String,
    required: [true, 'Address is required'],
    trim: true
  },
  phone: {
    type: String,
    required: [true, 'Phone number is required'],
    trim: true
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true
  },
  verificationStatus: {
    type: String,
    enum: Object.values(VERIFICATION_STATUS),
    default: VERIFICATION_STATUS.PENDING_APPROVAL,
    index: true
  },
  accountStatus: {
    type: String,
    enum: Object.values(ACCOUNT_STATUS),
    default: ACCOUNT_STATUS.INACTIVE,
    index: true
  },
  rejectionReason: {
    type: String,
    trim: true,
    default: null
  },
  additionalDocumentsRequested: {
    type: Boolean,
    default: false
  },
  documentRequestMessage: {
    type: String,
    trim: true,
    default: null
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  reviewedAt: {
    type: Date,
    default: null
  },
  suspensionReason: {
    type: String,
    trim: true,
    default: null
  },
  licenseDocuments: {
    type: [LicenseDocumentSchema],
    default: []
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
});

PharmacySchema.index({ verificationStatus: 1, accountStatus: 1 });

module.exports = mongoose.model('Pharmacy', PharmacySchema);
