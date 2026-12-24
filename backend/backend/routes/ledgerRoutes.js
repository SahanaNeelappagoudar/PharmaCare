const express = require('express');
const router = express.Router();
const {
  getStockLedger,
  getFinancialLedger,
  blockFinancialMutation,
  getBalance,
  getCounterpartyBalance
} = require('../controllers/ledgerController');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/roleCheck');

router.get('/stock', authenticate, requirePermission('VIEW_LEDGER', 'VIEW_INVENTORY'), getStockLedger);
router.get('/financial', authenticate, requirePermission('VIEW_LEDGER'), getFinancialLedger);
router.put('/financial/:id', authenticate, blockFinancialMutation);
router.patch('/financial/:id', authenticate, blockFinancialMutation);
router.delete('/financial/:id', authenticate, blockFinancialMutation);
router.get('/balance', authenticate, requirePermission('VIEW_LEDGER'), getBalance);
router.get('/counterparty/:counterpartyId', authenticate, requirePermission('VIEW_LEDGER'), getCounterpartyBalance);

module.exports = router;
