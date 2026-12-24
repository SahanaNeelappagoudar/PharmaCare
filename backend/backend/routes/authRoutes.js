const express = require('express');
const router = express.Router();
const {
  register,
  login,
  getProfile,
  addStaff,
  getStaff,
  updateStaff
} = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roleCheck');
const { licenseUpload } = require('../middleware/upload');
const { ROLES } = require('../config/constants');

// Support both JSON registration and multipart/form-data with licenseDocuments upload
const maybeUploadLicenseDocs = (req, res, next) => {
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    return licenseUpload.array('licenseDocuments', 5)(req, res, next);
  }
  return next();
};

router.post('/register', maybeUploadLicenseDocs, register);
router.post('/login', login);
router.get('/profile', authenticate, getProfile);
router.post('/add-staff', authenticate, authorizeRoles(ROLES.PHARMACY_OWNER), addStaff);
router.get('/staff', authenticate, authorizeRoles(ROLES.PHARMACY_OWNER), getStaff);
router.put('/staff/:id', authenticate, authorizeRoles(ROLES.PHARMACY_OWNER), updateStaff);

module.exports = router;
