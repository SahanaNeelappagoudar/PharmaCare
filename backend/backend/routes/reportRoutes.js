const express = require('express');
const router = express.Router();
const {
  getDashboardStats,
  getExpiryReport,
  getAuditLogs,
  getKPIMetrics
} = require('../controllers/reportController');
const { authenticate } = require('../middleware/auth');

router.get('/dashboard', authenticate, getDashboardStats);
router.get('/expiry', authenticate, getExpiryReport);
router.get('/audit', authenticate, getAuditLogs);
router.get('/kpi', authenticate, getKPIMetrics);

module.exports = router;
