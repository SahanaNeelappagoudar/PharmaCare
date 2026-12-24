const express = require('express');
const router = express.Router();
const {
  getDashboard,
  getPendingPharmacies,
  getAllPharmacies,
  downloadLicenseDocument,
  approvePharmacy,
  rejectPharmacy,
  requestDocuments,
  suspendPharmacy,
  reactivatePharmacy,
  getAllRequests,
  approveRequest,
  rejectRequest,
  getAllTransactions,
  getFinancialOverview,
  createFinancialReversal,
  getAllCommunications,
  getAuditLogs,
  getPharmacyUsers
} = require('../controllers/adminController');
const { authenticate } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/roleCheck');

// Every /api/admin/* route strictly requires authenticated ADMIN / SYSTEM_ADMIN
router.use(authenticate, requireAdmin);

// Dashboard
router.get('/dashboard', getDashboard);

// Pharmacy verification & lifecycle management
router.get('/pharmacies/pending', getPendingPharmacies);
router.get('/pharmacies', getAllPharmacies);
router.get('/pharmacies/:id/users', getPharmacyUsers);
router.get('/pharmacies/:id/documents/:docId', downloadLicenseDocument);
router.put('/pharmacies/:id/approve', approvePharmacy);
router.put('/pharmacies/:id/reject', rejectPharmacy);
router.put('/pharmacies/:id/suspend', suspendPharmacy);
router.put('/pharmacies/:id/reactivate', reactivatePharmacy);
router.put('/pharmacies/:id/request-documents', requestDocuments);

// Inter-pharmacy stock request control
router.get('/requests', getAllRequests);
router.put('/requests/:id/approve', approveRequest);
router.put('/requests/:id/reject', rejectRequest);

// Monitoring & immutable ledger oversight
router.get('/transactions', getAllTransactions);
router.get('/financial-overview', getFinancialOverview);
router.post('/financial/reversal', createFinancialReversal);
router.get('/communications', getAllCommunications);
router.get('/audit-logs', getAuditLogs);

module.exports = router;
