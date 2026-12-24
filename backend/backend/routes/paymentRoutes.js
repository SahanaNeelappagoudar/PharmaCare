const express = require('express');
const router = express.Router();
const {
  recordPayment,
  getPayments,
  getPaymentById
} = require('../controllers/paymentController');
const { authenticate } = require('../middleware/auth');
const { requirePharmacyUser, requirePermission } = require('../middleware/roleCheck');

router.post('/', authenticate, requirePharmacyUser, requirePermission('RECORD_PAYMENTS'), recordPayment);
router.get('/', authenticate, requirePermission('VIEW_LEDGER', 'RECORD_PAYMENTS', 'VIEW_TRANSACTIONS'), getPayments);
router.get('/:id', authenticate, requirePermission('VIEW_LEDGER', 'RECORD_PAYMENTS', 'VIEW_TRANSACTIONS'), getPaymentById);

module.exports = router;
