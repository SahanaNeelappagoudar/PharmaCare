const express = require('express');
const router = express.Router();
const {
  createMedicine,
  getAllMedicines,
  getMedicineById
} = require('../controllers/medicineController');
const { authenticate } = require('../middleware/auth');

router.post('/', authenticate, createMedicine);
router.get('/', authenticate, getAllMedicines);
router.get('/:id', authenticate, getMedicineById);

module.exports = router;
