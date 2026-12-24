const express = require('express');
const router = express.Router();
const {
  getAllTransactions,
  getTransactionById,
  dispatch,
  receive,
  cancel,
  simulateRollback
} = require('../controllers/transactionController');
const { authenticate } = require('../middleware/auth');
const { requirePharmacyUser, requirePermission } = require('../middleware/roleCheck');

router.get('/', authenticate, requirePermission('VIEW_TRANSACTIONS', 'PROCESS_TRANSACTIONS'), getAllTransactions);
router.get('/:id', authenticate, requirePermission('VIEW_TRANSACTIONS', 'PROCESS_TRANSACTIONS'), getTransactionById);
router.post('/:id/dispatch', authenticate, requirePharmacyUser, requirePermission('PROCESS_TRANSACTIONS'), dispatch);
router.post('/:id/receive', authenticate, requirePharmacyUser, requirePermission('PROCESS_TRANSACTIONS'), receive);
router.post('/:id/cancel', authenticate, requirePharmacyUser, requirePermission('PROCESS_TRANSACTIONS'), cancel);

// Gate 3 B1 Demonstration API
router.post('/test/simulate-rollback', authenticate, simulateRollback);

module.exports = router;
