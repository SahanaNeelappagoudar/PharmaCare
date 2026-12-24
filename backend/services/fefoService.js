const StockBatch = require('../models/StockBatch');
const { MINIMUM_SHELF_LIFE_DAYS } = require('../config/constants');

/**
 * FEFO (First Expiry, First Out) Service
 * Selects batches in ascending order of expiry date.
 * Excludes already expired batches and batches expiring in less than minimum shelf-life days.
 */
class FEFOService {
  /**
   * Find and allocate batches for a requested quantity using FEFO logic.
   * @param {string|ObjectId} pharmacyId - Supplier Pharmacy
   * @param {string|ObjectId} medicineId - Target Medicine
   * @param {number} requestedQuantity - Quantity needed
   * @param {ClientSession} session - Optional Mongoose session
   * @returns {Promise<{ allocations: Array, totalAvailable: number }>}
   */
  static async allocateBatches(pharmacyId, medicineId, requestedQuantity, session = null) {
    if (requestedQuantity <= 0) {
      throw new Error('Requested quantity must be greater than zero');
    }

    const minExpiryDate = new Date();
    minExpiryDate.setDate(minExpiryDate.getDate() + MINIMUM_SHELF_LIFE_DAYS);

    // Query active batches with available quantity > 0 and expiry date > minExpiryDate
    // Sort strictly by expiryDate ASC (First Expiry, First Out)
    const query = StockBatch.find({
      pharmacyId,
      medicineId,
      availableQuantity: { $gt: 0 },
      expiryDate: { $gt: minExpiryDate }
    }).sort({ expiryDate: 1 });

    if (session) {
      query.session(session);
    }

    const batches = await query.exec();

    // Calculate total available quantity across eligible batches
    const totalAvailable = batches.reduce((sum, b) => sum + b.availableQuantity, 0);

    if (totalAvailable < requestedQuantity) {
      throw new Error(
        `Insufficient eligible stock. Requested: ${requestedQuantity}, Eligible Available (FEFO): ${totalAvailable}`
      );
    }

    // Allocate across batches
    let remainingToAllocate = requestedQuantity;
    const allocations = [];

    for (const batch of batches) {
      if (remainingToAllocate <= 0) break;

      const takeQty = Math.min(batch.availableQuantity, remainingToAllocate);
      allocations.push({
        batchId: batch._id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        quantity: takeQty,
        unitPrice: batch.sellingPrice
      });

      remainingToAllocate -= takeQty;
    }

    return {
      allocations,
      totalAvailable,
      batchesEvaluated: batches.length
    };
  }
}

module.exports = FEFOService;
