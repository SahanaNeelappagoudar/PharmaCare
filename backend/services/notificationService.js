const crypto = require('crypto');
const Notification = require('../models/Notification');
const { ROLES } = require('../config/constants');

class NotificationService {
  static generateId() {
    return 'NTF-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  static async notifyAdmin({
    type,
    title,
    message,
    relatedPharmacyId = null,
    relatedRequestId = null,
    relatedTransactionId = null
  }) {
    try {
      return await Notification.create({
        notificationId: this.generateId(),
        recipientRole: ROLES.ADMIN,
        recipientPharmacyId: null,
        type,
        title,
        message,
        relatedPharmacyId,
        relatedRequestId,
        relatedTransactionId,
        isRead: false
      });
    } catch (err) {
      console.error('[Notification Admin Error]:', err.message);
      return null;
    }
  }

  static async notifyPharmacy({
    pharmacyId,
    type,
    title,
    message,
    relatedRequestId = null,
    relatedTransactionId = null
  }) {
    if (!pharmacyId) return null;
    try {
      return await Notification.create({
        notificationId: this.generateId(),
        recipientRole: null,
        recipientPharmacyId: pharmacyId,
        type,
        title,
        message,
        relatedPharmacyId: pharmacyId,
        relatedRequestId,
        relatedTransactionId,
        isRead: false
      });
    } catch (err) {
      console.error('[Notification Pharmacy Error]:', err.message);
      return null;
    }
  }
}

module.exports = NotificationService;
