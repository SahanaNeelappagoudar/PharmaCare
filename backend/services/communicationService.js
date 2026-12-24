const crypto = require('crypto');
const Communication = require('../models/Communication');
const { COMMUNICATION_STATUS } = require('../config/constants');

class CommunicationService {
  static generateId() {
    return 'COM-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  /**
   * Record a controlled inter-pharmacy communication entry in MongoDB.
   */
  static async record({
    senderPharmacyId = null,
    receiverPharmacyId = null,
    senderUserId,
    communicationType,
    message,
    requestId = null,
    transactionId = null,
    status = COMMUNICATION_STATUS.SENT,
    session = null
  }) {
    if (!senderUserId || !communicationType || !message) {
      return null;
    }

    const doc = {
      communicationId: this.generateId(),
      senderPharmacyId,
      receiverPharmacyId,
      senderUserId,
      communicationType,
      message,
      requestId,
      transactionId,
      status,
      createdAt: new Date()
    };

    try {
      if (session) {
        const created = await Communication.create([doc], { session });
        return created[0];
      }
      return await Communication.create(doc);
    } catch (err) {
      console.error('[Communication Service Error]:', err.message);
      return null;
    }
  }
}

module.exports = CommunicationService;
