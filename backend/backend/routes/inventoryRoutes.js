const express = require('express');
const router = express.Router();
const {
  addBatch,
  getMyInventory,
  searchInterPharmacyStock,
  getPharmacyInventory,
  updateBatch
} = require('../controllers/inventoryController');
const { authenticate } = require('../middleware/auth');
const { requirePermission, requirePharmacyUser } = require('../middleware/roleCheck');

router.post('/batches', authenticate, requirePharmacyUser, requirePermission('MANAGE_INVENTORY'), addBatch);
router.get('/', authenticate, requirePermission('VIEW_INVENTORY', 'MANAGE_INVENTORY'), getMyInventory);
router.get('/search', authenticate, requirePermission('SEARCH_MEDICINES', 'CREATE_REQUEST'), searchInterPharmacyStock);
router.get('/:pharmacyId', authenticate, requirePermission('VIEW_INVENTORY', 'MANAGE_INVENTORY'), getPharmacyInventory);
router.put('/:id', authenticate, requirePharmacyUser, requirePermission('MANAGE_INVENTORY'), updateBatch);

module.exports = router;
