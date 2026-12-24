/**
 * Controlled System Administrator Provisioning Script
 *
 * Reads credentials strictly from environment variables:
 *   ADMIN_NAME     (optional, default: 'PharmaCare System Administrator')
 *   ADMIN_EMAIL    (required)
 *   ADMIN_PASSWORD (required, min 8 chars)
 *
 * Usage:
 *   ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=StrongPassword! npm run provision-admin
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');
const AuditService = require('../services/auditService');
const { ROLES, isAdminRole } = require('../config/constants');

const provisionAdmin = async () => {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const name = (process.env.ADMIN_NAME || 'PharmaCare System Administrator').trim();

  if (!email || !password) {
    console.error('[Provision Admin] ERROR: ADMIN_EMAIL and ADMIN_PASSWORD environment variables are required.');
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('[Provision Admin] ERROR: ADMIN_PASSWORD must be at least 8 characters long.');
    process.exit(1);
  }

  try {
    const connStr = process.env.MONGO_URI;
    if (!connStr) {
      throw new Error('MONGO_URI environment variable is not set.');
    }

    await mongoose.connect(connStr);
    console.log('[Provision Admin] Connected to MongoDB.');

    const existing = await User.findOne({ email });
    if (existing) {
      if (isAdminRole(existing.role)) {
        console.log(`[Provision Admin] Admin user '${email}' already exists. No changes made.`);
        await mongoose.disconnect();
        process.exit(0);
      } else {
        throw new Error(`A non-admin user already exists with email '${email}'.`);
      }
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(password, salt);
    const userId = 'USR-ADMIN-' + crypto.randomBytes(3).toString('hex').toUpperCase();

    const admin = await User.create({
      userId,
      name,
      email,
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
      permissions: []
    });

    await AuditService.log({
      userId: admin._id,
      performedBy: admin._id,
      action: 'ADMIN_PROVISIONED',
      newStatus: 'ACTIVE',
      details: { userId, email }
    });

    console.log(`[Provision Admin] System Administrator '${email}' created successfully (ID: ${userId}).`);
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('[Provision Admin] Failed:', err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
};

provisionAdmin();
