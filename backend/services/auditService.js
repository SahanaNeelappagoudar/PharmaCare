const AuditLog = require('../models/AuditLog');
const crypto = require('crypto');

class AuditService {
  /**
   * Record an append-only audit log entry
   */
  static async log({
    transactionId = null,
    requestId = null,
    pharmacyId = null,
    userId = null,
    performedBy = null,
    action,
    previousStatus = null,
    newStatus = null,
    reason = null,
    details = null,
    session = null
  }) {
    try {
      const logId = 'LOG-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      const actorId = performedBy || userId || null;
      const doc = {
        logId,
        transactionId,
        requestId,
        pharmacyId,
        userId: actorId,
        performedBy: actorId,
        action,
        previousStatus,
        newStatus,
        reason,
        details,
        timestamp: new Date()
      };

      if (session) {
        return await AuditLog.create([doc], { session });
      } else {
        return await AuditLog.create(doc);
      }
    } catch (err) {
      console.error('[Audit Log Error]:', err.message);
      // Non-fatal if logging outside transaction fails
    }
  }
}

module.exports = AuditService;
