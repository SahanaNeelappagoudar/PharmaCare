const express = require('express');
const router = express.Router();
const {
  createCommunication,
  getCommunications,
  getCommunicationById
} = require('../controllers/communicationController');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/roleCheck');

router.post('/', authenticate, requirePermission('COMMUNICATE'), createCommunication);
router.get('/', authenticate, requirePermission('COMMUNICATE'), getCommunications);
router.get('/:id', authenticate, requirePermission('COMMUNICATE'), getCommunicationById);

module.exports = router;
