const mongoose = require('mongoose');
const { ROLES, isAdminRole } = require('../config/constants');

const UserSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  pharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Pharmacy',
    default: null,
    required: function () {
      return !isAdminRole(this.role);
    },
    index: true
  },
  name: {
    type: String,
    required: [true, 'User name is required'],
    trim: true
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true
  },
  passwordHash: {
    type: String,
    required: [true, 'Password hash is required']
  },
  role: {
    type: String,
    enum: Object.values(ROLES),
    default: ROLES.PHARMACY_STAFF,
    index: true
  },
  isActive: {
    type: Boolean,
    default: true,
    index: true
  },
  permissions: {
    type: [String],
    default: []
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

UserSchema.index({ pharmacyId: 1, role: 1 });

module.exports = mongoose.model('User', UserSchema);
