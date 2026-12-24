const express = require('express');
const router = express.Router();
const {
  getAllPharmacies,
  getPharmacyById,
  downloadOwnDocument,
  updatePharmacy
} = require('../controllers/pharmacyController');
const { authenticate } = require('../middleware/auth');

router.get('/', authenticate, getAllPharmacies);
router.get('/:id/documents/:docId', authenticate, downloadOwnDocument);
router.get('/:id', authenticate, getPharmacyById);
router.put('/:id', authenticate, updatePharmacy);

module.exports = router;
