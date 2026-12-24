const express = require('express');
const router = express.Router();
const {
  createRequest,
  getIncomingRequests,
  getOutgoingRequests,
  getRequestById,
  acceptRequest,
  rejectRequest
} = require('../controllers/requestController');
const { authenticate } = require('../middleware/auth');
const { requirePharmacyUser, requirePermission } = require('../middleware/roleCheck');

router.post('/', authenticate, requirePharmacyUser, requirePermission('CREATE_REQUEST'), createRequest);
router.get('/incoming', authenticate, requirePermission('VIEW_TRANSACTIONS', 'PROCESS_TRANSACTIONS', 'CREATE_REQUEST'), getIncomingRequests);
router.get('/outgoing', authenticate, requirePermission('VIEW_TRANSACTIONS', 'PROCESS_TRANSACTIONS', 'CREATE_REQUEST'), getOutgoingRequests);
router.get('/:id', authenticate, requirePermission('VIEW_TRANSACTIONS', 'PROCESS_TRANSACTIONS', 'CREATE_REQUEST'), getRequestById);
router.put('/:id/accept', authenticate, requirePharmacyUser, requirePermission('PROCESS_TRANSACTIONS'), acceptRequest);
router.put('/:id/reject', authenticate, requirePharmacyUser, requirePermission('PROCESS_TRANSACTIONS'), rejectRequest);

module.exports = router;
