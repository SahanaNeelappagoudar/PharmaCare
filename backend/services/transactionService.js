const mongoose = require('mongoose');
const crypto = require('crypto');
const StockRequest = require('../models/StockRequest');
const StockTransaction = require('../models/StockTransaction');
const StockBatch = require('../models/StockBatch');
const Medicine = require('../models/Medicine');
const Pharmacy = require('../models/Pharmacy');
const FEFOService = require('./fefoService');
const LedgerService = require('./ledgerService');
const AuditService = require('./auditService');
const CommunicationService = require('./communicationService');
const NotificationService = require('./notificationService');
const {
  REQUEST_STATUS,
  ADMIN_APPROVAL_STATUS,
  SUPPLIER_APPROVAL_STATUS,
  TRANSACTION_STATUS,
  MOVEMENT_TYPE,
  NON_TRANSFERABLE_CATEGORIES,
  COMMUNICATION_TYPES,
  NOTIFICATION_TYPES,
  ACCOUNT_STATUS,
  isPharmacyApproved
} = require('../config/constants');

class TransactionService {
  /**
   * Helper to generate unique IDs
   */
  static generateId(prefix = 'TX') {
    return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  /**
   * Ensure a pharmacy is both ACTIVE and APPROVED/VERIFIED
   */
  static isEligiblePharmacy(pharmacy) {
    return (
      pharmacy &&
      pharmacy.accountStatus === ACCOUNT_STATUS.ACTIVE &&
      isPharmacyApproved(pharmacy.verificationStatus)
    );
  }

  /**
   * Buyer creates a stock request to another pharmacy -> status starts at PENDING_ADMIN_APPROVAL
   */
  static async createStockRequest({
    buyerPharmacyId,
    supplierPharmacyId,
    medicineId,
    requestedQuantity,
    agreedUnitPrice,
    notes = '',
    userId = null
  }) {
    if (buyerPharmacyId.toString() === supplierPharmacyId.toString()) {
      throw new Error('Buyer pharmacy and supplier pharmacy cannot be the same');
    }

    if (requestedQuantity <= 0) {
      throw new Error('Requested quantity must be at least 1');
    }

    if (agreedUnitPrice < 0 || Number.isNaN(agreedUnitPrice)) {
      throw new Error('Agreed unit price must be a non-negative number');
    }

    // Verify buyer and supplier pharmacies are active and admin-approved
    const [buyer, supplier, medicine] = await Promise.all([
      Pharmacy.findById(buyerPharmacyId),
      Pharmacy.findById(supplierPharmacyId),
      Medicine.findById(medicineId)
    ]);

    if (!this.isEligiblePharmacy(buyer)) {
      const err = new Error('Buyer pharmacy account is not active and verified by the administrator');
      err.status = 403;
      throw err;
    }
    if (!this.isEligiblePharmacy(supplier)) {
      const err = new Error('Supplier pharmacy account is not active and verified by the administrator');
      err.status = 400;
      throw err;
    }
    if (!medicine) {
      const err = new Error('Medicine not found');
      err.status = 404;
      throw err;
    }

    // Check medicine regulatory transfer eligibility
    if (!medicine.isTransferEligible || NON_TRANSFERABLE_CATEGORIES.includes(medicine.category)) {
      const err = new Error(`Medicine '${medicine.medicineName}' falls under restricted category and cannot be transferred inter-pharmacy`);
      err.status = 400;
      throw err;
    }

    // Check supplier has eligible stock available (FEFO check)
    await FEFOService.allocateBatches(supplierPharmacyId, medicineId, requestedQuantity);

    const requestId = this.generateId('REQ');
    const request = new StockRequest({
      requestId,
      fromPharmacyId: buyerPharmacyId,
      toPharmacyId: supplierPharmacyId,
      medicineId,
      requestedQuantity,
      agreedUnitPrice,
      status: REQUEST_STATUS.PENDING_ADMIN_APPROVAL,
      adminApprovalStatus: ADMIN_APPROVAL_STATUS.PENDING_ADMIN_APPROVAL,
      supplierApprovalStatus: SUPPLIER_APPROVAL_STATUS.AWAITING_ADMIN,
      notes
    });

    await request.save();

    await AuditService.log({
      requestId: request._id,
      pharmacyId: buyerPharmacyId,
      userId,
      action: 'STOCK_REQUEST_CREATED',
      previousStatus: null,
      newStatus: REQUEST_STATUS.PENDING_ADMIN_APPROVAL,
      details: {
        requestId,
        buyerPharmacy: buyer.pharmacyName,
        supplierPharmacy: supplier.pharmacyName,
        requestedQuantity,
        agreedUnitPrice,
        medicineName: medicine.medicineName
      }
    });

    if (userId) {
      await CommunicationService.record({
        senderPharmacyId: buyerPharmacyId,
        receiverPharmacyId: supplierPharmacyId,
        senderUserId: userId,
        communicationType: COMMUNICATION_TYPES.MEDICINE_STOCK_REQUEST,
        message: `${buyer.pharmacyName} requested ${requestedQuantity} units of ${medicine.medicineName} at ₹${agreedUnitPrice}/unit from ${supplier.pharmacyName}. Awaiting administrator approval.${notes ? ` Notes: ${notes}` : ''}`,
        requestId: request._id
      });
    }

    await NotificationService.notifyAdmin({
      type: NOTIFICATION_TYPES.STOCK_REQUEST_PENDING_ADMIN,
      title: `New Stock Request: ${requestId}`,
      message: `${buyer.pharmacyName} requested ${requestedQuantity} units of ${medicine.medicineName} from ${supplier.pharmacyName}. Review required.`,
      relatedPharmacyId: buyerPharmacyId,
      relatedRequestId: request._id
    });

    return request;
  }

  /**
   * System Administrator approves a pending stock request -> moves to PENDING_SUPPLIER_APPROVAL
   */
  static async adminApproveStockRequest(requestId, adminUserId, remarks = '') {
    const request = await StockRequest.findById(requestId)
      .populate('fromPharmacyId')
      .populate('toPharmacyId')
      .populate('medicineId');

    if (!request) {
      const err = new Error('Stock request not found');
      err.status = 404;
      throw err;
    }

    if (
      request.status !== REQUEST_STATUS.PENDING_ADMIN_APPROVAL &&
      request.status !== 'PENDING'
    ) {
      const err = new Error(`Request cannot be admin-approved from status '${request.status}'`);
      err.status = 400;
      throw err;
    }

    // Re-verify both pharmacies remain active and approved
    if (!this.isEligiblePharmacy(request.fromPharmacyId) || !this.isEligiblePharmacy(request.toPharmacyId)) {
      const err = new Error('Both buyer and supplier pharmacies must be ACTIVE and APPROVED before request approval');
      err.status = 400;
      throw err;
    }

    // Re-verify medicine eligibility and stock availability
    if (!request.medicineId.isTransferEligible || NON_TRANSFERABLE_CATEGORIES.includes(request.medicineId.category)) {
      const err = new Error(`Medicine '${request.medicineId.medicineName}' is not eligible for inter-pharmacy transfer`);
      err.status = 400;
      throw err;
    }

    await FEFOService.allocateBatches(
      request.toPharmacyId._id,
      request.medicineId._id,
      request.requestedQuantity
    );

    const prevStatus = request.status;
    request.adminApprovalStatus = ADMIN_APPROVAL_STATUS.ADMIN_APPROVED;
    request.adminReviewedBy = adminUserId;
    request.adminReviewedAt = new Date();
    request.adminRemarks = remarks || 'Approved by System Administrator';
    request.supplierApprovalStatus = SUPPLIER_APPROVAL_STATUS.PENDING_SUPPLIER_APPROVAL;
    request.status = REQUEST_STATUS.PENDING_SUPPLIER_APPROVAL;
    await request.save();

    await AuditService.log({
      requestId: request._id,
      pharmacyId: request.toPharmacyId._id,
      userId: adminUserId,
      performedBy: adminUserId,
      action: 'STOCK_REQUEST_ADMIN_APPROVED',
      previousStatus: prevStatus,
      newStatus: REQUEST_STATUS.PENDING_SUPPLIER_APPROVAL,
      reason: request.adminRemarks,
      details: {
        requestId: request.requestId,
        buyerPharmacy: request.fromPharmacyId.pharmacyName,
        supplierPharmacy: request.toPharmacyId.pharmacyName,
        medicineName: request.medicineId.medicineName,
        requestedQuantity: request.requestedQuantity
      }
    });

    await NotificationService.notifyPharmacy({
      pharmacyId: request.toPharmacyId._id,
      type: NOTIFICATION_TYPES.STOCK_REQUEST_ADMIN_APPROVED,
      title: `Request Approved by Admin: ${request.requestId}`,
      message: `Admin approved transfer request for ${request.requestedQuantity} units of ${request.medicineId.medicineName} from ${request.fromPharmacyId.pharmacyName}. You may now accept or reject.`,
      relatedRequestId: request._id
    });

    await NotificationService.notifyPharmacy({
      pharmacyId: request.fromPharmacyId._id,
      type: NOTIFICATION_TYPES.STOCK_REQUEST_ADMIN_APPROVED,
      title: `Request Cleared Admin Review: ${request.requestId}`,
      message: `Your request for ${request.medicineId.medicineName} was approved by the administrator and forwarded to ${request.toPharmacyId.pharmacyName}.`,
      relatedRequestId: request._id
    });

    return request;
  }

  /**
   * System Administrator rejects a pending stock request -> ADMIN_REJECTED
   */
  static async adminRejectStockRequest(requestId, adminUserId, remarks = '') {
    if (!remarks || !remarks.trim()) {
      const err = new Error('Rejection reason/remarks is required');
      err.status = 400;
      throw err;
    }

    const request = await StockRequest.findById(requestId)
      .populate('fromPharmacyId')
      .populate('toPharmacyId')
      .populate('medicineId');

    if (!request) {
      const err = new Error('Stock request not found');
      err.status = 404;
      throw err;
    }

    if (
      request.status !== REQUEST_STATUS.PENDING_ADMIN_APPROVAL &&
      request.status !== 'PENDING'
    ) {
      const err = new Error(`Request cannot be admin-rejected from status '${request.status}'`);
      err.status = 400;
      throw err;
    }

    const prevStatus = request.status;
    request.adminApprovalStatus = ADMIN_APPROVAL_STATUS.ADMIN_REJECTED;
    request.adminReviewedBy = adminUserId;
    request.adminReviewedAt = new Date();
    request.adminRemarks = remarks.trim();
    request.supplierApprovalStatus = SUPPLIER_APPROVAL_STATUS.CANCELLED;
    request.status = REQUEST_STATUS.ADMIN_REJECTED;
    await request.save();

    await AuditService.log({
      requestId: request._id,
      pharmacyId: request.fromPharmacyId._id,
      userId: adminUserId,
      performedBy: adminUserId,
      action: 'STOCK_REQUEST_ADMIN_REJECTED',
      previousStatus: prevStatus,
      newStatus: REQUEST_STATUS.ADMIN_REJECTED,
      reason: remarks.trim(),
      details: {
        requestId: request.requestId,
        buyerPharmacy: request.fromPharmacyId.pharmacyName,
        supplierPharmacy: request.toPharmacyId.pharmacyName
      }
    });

    await NotificationService.notifyPharmacy({
      pharmacyId: request.fromPharmacyId._id,
      type: NOTIFICATION_TYPES.STOCK_REQUEST_ADMIN_REJECTED,
      title: `Request Rejected by Admin: ${request.requestId}`,
      message: `Admin rejected your request for ${request.medicineId.medicineName}. Reason: ${remarks.trim()}`,
      relatedRequestId: request._id
    });

    return request;
  }

  /**
   * Supplier accepts request -> Stock is reserved using FEFO
   * Strictly requires prior Administrator Approval!
   */
  static async acceptStockRequest(requestId, supplierPharmacyId, userId = null) {
    const request = await StockRequest.findOne({
      _id: requestId,
      toPharmacyId: supplierPharmacyId
    }).populate('medicineId');

    if (!request) {
      const err = new Error('Request not found or not authorized for this supplier');
      err.status = 404;
      throw err;
    }

    // Verify supplier pharmacy is still active & approved
    const [supplier, buyer] = await Promise.all([
      Pharmacy.findById(supplierPharmacyId),
      Pharmacy.findById(request.fromPharmacyId)
    ]);
    if (!this.isEligiblePharmacy(supplier) || !this.isEligiblePharmacy(buyer)) {
      const err = new Error('Both supplier and buyer pharmacies must be active and approved to proceed');
      err.status = 403;
      throw err;
    }

    const allowedForSupplier = [
      REQUEST_STATUS.ADMIN_APPROVED,
      REQUEST_STATUS.PENDING_SUPPLIER_APPROVAL
    ];

    if (request.adminApprovalStatus !== ADMIN_APPROVAL_STATUS.ADMIN_APPROVED || !allowedForSupplier.includes(request.status)) {
      const err = new Error(`Cannot accept request in '${request.status}' status. Administrator approval is required before supplier processing.`);
      err.status = 403;
      throw err;
    }

    // Perform FEFO allocation
    const { allocations } = await FEFOService.allocateBatches(
      supplierPharmacyId,
      request.medicineId._id,
      request.requestedQuantity
    );

    // Atomically reserve stock across allocated batches
    // Conditional update: availableQuantity >= takeQty
    for (const alloc of allocations) {
      const updated = await StockBatch.findOneAndUpdate(
        {
          _id: alloc.batchId,
          availableQuantity: { $gte: alloc.quantity }
        },
        {
          $inc: {
            availableQuantity: -alloc.quantity,
            reservedQuantity: alloc.quantity
          }
        },
        { new: true }
      );

      if (!updated) {
        // Rollback any earlier batch reservations in this loop
        for (const prevAlloc of allocations) {
          if (prevAlloc.batchId.toString() === alloc.batchId.toString()) break;
          await StockBatch.findByIdAndUpdate(prevAlloc.batchId, {
            $inc: {
              availableQuantity: prevAlloc.quantity,
              reservedQuantity: -prevAlloc.quantity
            }
          });
        }
        throw new Error(`Concurrency race: stock for batch ${alloc.batchNumber} was modified by another operation. Please retry.`);
      }
    }

    // Update request status
    const prevStatus = request.status;
    request.status = REQUEST_STATUS.ACCEPTED;
    request.supplierApprovalStatus = SUPPLIER_APPROVAL_STATUS.ACCEPTED;
    await request.save();

    // Create StockTransaction in ACCEPTED status
    const transactionId = this.generateId('TXN');
    const totalAmount = Number((request.requestedQuantity * request.agreedUnitPrice).toFixed(2));

    const transaction = new StockTransaction({
      transactionId,
      requestId: request._id,
      fromPharmacyId: supplierPharmacyId,
      toPharmacyId: request.fromPharmacyId,
      medicineId: request.medicineId._id,
      batchDetails: allocations,
      quantity: request.requestedQuantity,
      unitPrice: request.agreedUnitPrice,
      totalAmount,
      status: TRANSACTION_STATUS.ACCEPTED,
      financialPostingStatus: 'PENDING'
    });

    await transaction.save();

    await AuditService.log({
      transactionId: transaction._id,
      requestId: request._id,
      pharmacyId: supplierPharmacyId,
      userId,
      action: 'STOCK_REQUEST_ACCEPTED_AND_RESERVED',
      previousStatus: prevStatus,
      newStatus: REQUEST_STATUS.ACCEPTED,
      details: { transactionId, reservedQuantity: request.requestedQuantity, batchDetails: allocations }
    });

    if (userId) {
      await CommunicationService.record({
        senderPharmacyId: supplierPharmacyId,
        receiverPharmacyId: request.fromPharmacyId,
        senderUserId: userId,
        communicationType: COMMUNICATION_TYPES.REQUEST_ACCEPTANCE,
        message: `${supplier.pharmacyName} accepted stock request ${request.requestId} for ${request.requestedQuantity} units of ${request.medicineId.medicineName}. Stock reserved via FEFO. Transaction: ${transactionId}.`,
        requestId: request._id,
        transactionId: transaction._id
      });
    }

    await NotificationService.notifyPharmacy({
      pharmacyId: request.fromPharmacyId,
      type: NOTIFICATION_TYPES.STOCK_REQUEST_ACCEPTED,
      title: `Request Accepted: ${request.requestId}`,
      message: `${supplier.pharmacyName} accepted your request and reserved stock. Transaction ID: ${transactionId}.`,
      relatedRequestId: request._id,
      relatedTransactionId: transaction._id
    });

    return { request, transaction };
  }

  /**
   * Supplier rejects request (only after admin approval)
   */
  static async rejectStockRequest(requestId, supplierPharmacyId, reason = '', userId = null) {
    const request = await StockRequest.findOne({
      _id: requestId,
      toPharmacyId: supplierPharmacyId
    }).populate('medicineId');

    if (!request) {
      const err = new Error('Request not found or not authorized for this supplier');
      err.status = 404;
      throw err;
    }

    const allowedForSupplier = [
      REQUEST_STATUS.ADMIN_APPROVED,
      REQUEST_STATUS.PENDING_SUPPLIER_APPROVAL
    ];

    if (request.adminApprovalStatus !== ADMIN_APPROVAL_STATUS.ADMIN_APPROVED || !allowedForSupplier.includes(request.status)) {
      const err = new Error(`Cannot reject request in '${request.status}' status. Administrator approval is required before supplier processing.`);
      err.status = 403;
      throw err;
    }

    const prevStatus = request.status;
    request.status = REQUEST_STATUS.REJECTED;
    request.supplierApprovalStatus = SUPPLIER_APPROVAL_STATUS.REJECTED;
    if (reason) request.notes = `${request.notes ? request.notes + ' | ' : ''}Rejected: ${reason}`;
    await request.save();

    await AuditService.log({
      requestId: request._id,
      pharmacyId: supplierPharmacyId,
      userId,
      action: 'STOCK_REQUEST_REJECTED',
      previousStatus: prevStatus,
      newStatus: REQUEST_STATUS.REJECTED,
      reason,
      details: { requestId: request.requestId, reason }
    });

    if (userId) {
      await CommunicationService.record({
        senderPharmacyId: supplierPharmacyId,
        receiverPharmacyId: request.fromPharmacyId,
        senderUserId: userId,
        communicationType: COMMUNICATION_TYPES.REQUEST_REJECTION,
        message: `Supplier rejected stock request ${request.requestId} for ${request.medicineId?.medicineName || 'medicine'}.${reason ? ` Reason: ${reason}` : ''}`,
        requestId: request._id
      });
    }

    await NotificationService.notifyPharmacy({
      pharmacyId: request.fromPharmacyId,
      type: NOTIFICATION_TYPES.STOCK_REQUEST_REJECTED,
      title: `Request Rejected by Supplier: ${request.requestId}`,
      message: `Supplier rejected your stock request.${reason ? ` Reason: ${reason}` : ''}`,
      relatedRequestId: request._id
    });

    return request;
  }

  /**
   * Supplier dispatches the medicines
   */
  static async dispatchTransaction(transactionId, supplierPharmacyId, userId = null) {
    const tx = await StockTransaction.findOne({
      _id: transactionId,
      fromPharmacyId: supplierPharmacyId
    });

    if (!tx) {
      const err = new Error('Transaction not found or unauthorized');
      err.status = 404;
      throw err;
    }

    if (tx.status !== TRANSACTION_STATUS.ACCEPTED) {
      const err = new Error(`Cannot dispatch transaction in '${tx.status}' status`);
      err.status = 400;
      throw err;
    }

    tx.status = TRANSACTION_STATUS.DISPATCHED;
    tx.dispatchedAt = new Date();
    await tx.save();

    // Reflect status on linked stock request
    await StockRequest.findByIdAndUpdate(tx.requestId, { status: REQUEST_STATUS.DISPATCHED });

    await AuditService.log({
      transactionId: tx._id,
      requestId: tx.requestId,
      pharmacyId: supplierPharmacyId,
      userId,
      action: 'STOCK_DISPATCHED',
      previousStatus: TRANSACTION_STATUS.ACCEPTED,
      newStatus: TRANSACTION_STATUS.DISPATCHED,
      details: { transactionId: tx.transactionId }
    });

    if (userId) {
      await CommunicationService.record({
        senderPharmacyId: supplierPharmacyId,
        receiverPharmacyId: tx.toPharmacyId,
        senderUserId: userId,
        communicationType: COMMUNICATION_TYPES.DISPATCH_NOTIFICATION,
        message: `Medicines dispatched for transaction ${tx.transactionId} (${tx.quantity} units). Please confirm receipt upon delivery.`,
        requestId: tx.requestId,
        transactionId: tx._id
      });
    }

    await NotificationService.notifyPharmacy({
      pharmacyId: tx.toPharmacyId,
      type: NOTIFICATION_TYPES.STOCK_DISPATCHED,
      title: `Stock Dispatched: ${tx.transactionId}`,
      message: `${tx.quantity} units have been dispatched. Confirm receipt once delivered.`,
      relatedRequestId: tx.requestId,
      relatedTransactionId: tx._id
    });

    return tx;
  }

  /**
   * Buyer confirms receipt -> ATOMIC POSTING IN MONGODB TRANSACTION
   * Supports MongoDB Replica Set / Atlas Sessions, and falls back to atomic compensating rollback on standalone.
   */
  static async receiveAndCompleteTransaction({
    transactionId,
    buyerPharmacyId,
    userId = null,
    injectFailure = false // Gate 3 B1 demonstration hook
  }) {
    const tx = await StockTransaction.findOne({
      _id: transactionId,
      toPharmacyId: buyerPharmacyId
    }).populate('medicineId');

    if (!tx) {
      const err = new Error('Transaction not found or unauthorized');
      err.status = 404;
      throw err;
    }

    if (tx.status !== TRANSACTION_STATUS.DISPATCHED) {
      const err = new Error(`Cannot receive transaction in '${tx.status}' status. It must be DISPATCHED.`);
      err.status = 400;
      throw err;
    }

    // Check if connected MongoDB deployment supports transactions (ReplicaSet or Mongos)
    const topologyType = mongoose.connection.client?.topology?.description?.type;
    const supportsTransactions = topologyType === 'ReplicaSetWithPrimary' || topologyType === 'Sharded';

    let session = null;
    let isSessionActive = false;

    if (supportsTransactions) {
      try {
        session = await mongoose.startSession();
        session.startTransaction();
        isSessionActive = true;
      } catch (sessionErr) {
        if (session) session.endSession();
        session = null;
        isSessionActive = false;
      }
    }

    // Keep track of mutations for compensating rollback if standalone
    const executedMutations = {
      supplierDeductions: [],
      buyerBatchUpdates: [],
      createdStockLedgerIds: [],
      createdFinLedgerIds: []
    };

    try {
      // 1. DEDUCT SUPPLIER RESERVED QUANTITY
      for (const batchAlloc of tx.batchDetails) {
        const query = {
          _id: batchAlloc.batchId,
          reservedQuantity: { $gte: batchAlloc.quantity }
        };
        const update = { $inc: { reservedQuantity: -batchAlloc.quantity } };
        const options = { new: true };
        if (isSessionActive) options.session = session;

        const supplierBatch = await StockBatch.findOneAndUpdate(query, update, options);

        if (!supplierBatch) {
          throw new Error(`Failed to deduct reserved stock for batch ${batchAlloc.batchNumber}. Reserved quantity insufficient.`);
        }

        executedMutations.supplierDeductions.push({
          batchId: batchAlloc.batchId,
          quantity: batchAlloc.quantity
        });

        // 2. CREATE STOCK LEDGER ENTRY (SUPPLIER - OUT)
        const outEntry = await LedgerService.recordStockMovement({
          transactionId: tx._id,
          pharmacyId: tx.fromPharmacyId,
          batchId: batchAlloc.batchId,
          medicineId: tx.medicineId._id,
          movementType: MOVEMENT_TYPE.OUT,
          quantity: batchAlloc.quantity,
          notes: `Stock dispatched to buyer (Tx: ${tx.transactionId})`,
          session: isSessionActive ? session : null
        });
        executedMutations.createdStockLedgerIds.push(outEntry._id);
      }

      // =========================================================================
      // GATE 3 B1 TEST FAILURE INJECTION HOOK
      // =========================================================================
      if (injectFailure) {
        throw new Error('[GATE 3 B1 SIMULATED FAILURE]: Database write failure injected during stock receipt posting. Initiating atomic rollback.');
      }

      // 3. ADD INCOMING STOCK TO BUYER'S INVENTORY
      for (const batchAlloc of tx.batchDetails) {
        const buyerFindQuery = StockBatch.findOne({
          pharmacyId: buyerPharmacyId,
          medicineId: tx.medicineId._id,
          batchNumber: batchAlloc.batchNumber
        });
        if (isSessionActive) buyerFindQuery.session(session);

        let buyerBatch = await buyerFindQuery.exec();

        if (buyerBatch) {
          buyerBatch.availableQuantity += batchAlloc.quantity;
          if (isSessionActive) {
            await buyerBatch.save({ session });
          } else {
            await buyerBatch.save();
          }
          executedMutations.buyerBatchUpdates.push({
            batchId: buyerBatch._id,
            addedQuantity: batchAlloc.quantity,
            isNew: false
          });
        } else {
          const newBatchId = 'BAT-' + Date.now() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
          buyerBatch = new StockBatch({
            batchId: newBatchId,
            pharmacyId: buyerPharmacyId,
            medicineId: tx.medicineId._id,
            batchNumber: batchAlloc.batchNumber,
            expiryDate: batchAlloc.expiryDate,
            availableQuantity: batchAlloc.quantity,
            reservedQuantity: 0,
            purchasePrice: tx.unitPrice,
            sellingPrice: Number((tx.unitPrice * 1.15).toFixed(2))
          });

          if (isSessionActive) {
            await buyerBatch.save({ session });
          } else {
            await buyerBatch.save();
          }
          executedMutations.buyerBatchUpdates.push({
            batchId: buyerBatch._id,
            addedQuantity: batchAlloc.quantity,
            isNew: true
          });
        }

        // 4. CREATE STOCK LEDGER ENTRY (BUYER - IN)
        const inEntry = await LedgerService.recordStockMovement({
          transactionId: tx._id,
          pharmacyId: buyerPharmacyId,
          batchId: buyerBatch._id,
          medicineId: tx.medicineId._id,
          movementType: MOVEMENT_TYPE.IN,
          quantity: batchAlloc.quantity,
          notes: `Stock received from supplier (Tx: ${tx.transactionId})`,
          session: isSessionActive ? session : null
        });
        executedMutations.createdStockLedgerIds.push(inEntry._id);
      }

      // 5. POST BALANCED DOUBLE-ENTRY FINANCIAL LEDGER RECORDS
      const finEntries = await LedgerService.recordTransactionFinancials({
        transactionId: tx._id,
        supplierPharmacyId: tx.fromPharmacyId,
        buyerPharmacyId: buyerPharmacyId,
        totalAmount: tx.totalAmount,
        medicineName: tx.medicineId.medicineName,
        session: isSessionActive ? session : null
      });
      finEntries.forEach(fe => executedMutations.createdFinLedgerIds.push(fe._id));

      // 6. UPDATE TRANSACTION STATUS TO COMPLETED
      tx.status = TRANSACTION_STATUS.COMPLETED;
      tx.financialPostingStatus = 'POSTED';
      tx.failureReason = null;
      tx.receivedAt = new Date();
      tx.completedAt = new Date();
      if (isSessionActive) {
        await tx.save({ session });
        await StockRequest.findByIdAndUpdate(
          tx.requestId,
          { status: REQUEST_STATUS.COMPLETED },
          { session }
        );
      } else {
        await tx.save();
        await StockRequest.findByIdAndUpdate(tx.requestId, { status: REQUEST_STATUS.COMPLETED });
      }

      // 7. RECORD AUDIT LOG
      await AuditService.log({
        transactionId: tx._id,
        requestId: tx.requestId,
        pharmacyId: buyerPharmacyId,
        userId,
        action: 'FINANCIAL_LEDGER_POSTED',
        previousStatus: TRANSACTION_STATUS.DISPATCHED,
        newStatus: TRANSACTION_STATUS.COMPLETED,
        details: { transactionId: tx.transactionId, totalAmount: tx.totalAmount },
        session: isSessionActive ? session : null
      });

      if (isSessionActive) {
        await session.commitTransaction();
        session.endSession();
      }

      if (userId) {
        await CommunicationService.record({
          senderPharmacyId: buyerPharmacyId,
          receiverPharmacyId: tx.fromPharmacyId,
          senderUserId: userId,
          communicationType: COMMUNICATION_TYPES.RECEIPT_CONFIRMATION,
          message: `Receipt confirmed for transaction ${tx.transactionId}. ${tx.quantity} units of ${tx.medicineId.medicineName} posted to stock and financial ledgers (₹${tx.totalAmount}).`,
          requestId: tx.requestId,
          transactionId: tx._id
        });
      }

      await NotificationService.notifyPharmacy({
        pharmacyId: tx.fromPharmacyId,
        type: NOTIFICATION_TYPES.STOCK_RECEIVED,
        title: `Transaction Completed: ${tx.transactionId}`,
        message: `Buyer confirmed receipt of ${tx.quantity} units. Double-entry financial ledger posted for ₹${tx.totalAmount}.`,
        relatedRequestId: tx.requestId,
        relatedTransactionId: tx._id
      });

      return tx;
    } catch (error) {
      if (isSessionActive) {
        await session.abortTransaction();
        session.endSession();
      } else {
        // Standalone Compensating Rollback: Reverse any partial mutations cleanly
        const StockLedger = require('../models/StockLedger');
        const FinancialLedger = require('../models/FinancialLedger');

        // Roll back supplier reserved deductions
        for (const item of executedMutations.supplierDeductions) {
          await StockBatch.findByIdAndUpdate(item.batchId, {
            $inc: { reservedQuantity: item.quantity }
          });
        }

        // Roll back buyer stock additions
        for (const item of executedMutations.buyerBatchUpdates) {
          if (item.isNew) {
            await StockBatch.findByIdAndDelete(item.batchId);
          } else {
            await StockBatch.findByIdAndUpdate(item.batchId, {
              $inc: { availableQuantity: -item.addedQuantity }
            });
          }
        }

        // Delete any uncommitted ledger entries created during the failed attempt
        if (executedMutations.createdStockLedgerIds.length > 0) {
          await StockLedger.collection.deleteMany({ _id: { $in: executedMutations.createdStockLedgerIds } });
        }
        if (executedMutations.createdFinLedgerIds.length > 0) {
          await FinancialLedger.collection.deleteMany({ _id: { $in: executedMutations.createdFinLedgerIds } });
        }
      }

      throw error;
    }
  }

  /**
   * Cancel an accepted transaction before dispatch (releases reserved stock)
   */
  static async cancelTransaction(transactionId, pharmacyId, reason = '', userId = null) {
    const tx = await StockTransaction.findOne({
      _id: transactionId,
      $or: [{ fromPharmacyId: pharmacyId }, { toPharmacyId: pharmacyId }]
    });

    if (!tx) {
      const err = new Error('Transaction not found or unauthorized');
      err.status = 404;
      throw err;
    }

    if (tx.status !== TRANSACTION_STATUS.ACCEPTED) {
      const err = new Error(`Cannot cancel transaction in '${tx.status}' status. Dispatched or completed transactions cannot be cancelled.`);
      err.status = 400;
      throw err;
    }

    // Release reserved stock on supplier side
    for (const alloc of tx.batchDetails) {
      await StockBatch.findByIdAndUpdate(alloc.batchId, {
        $inc: {
          availableQuantity: alloc.quantity,
          reservedQuantity: -alloc.quantity
        }
      });
    }

    tx.status = TRANSACTION_STATUS.CANCELLED;
    tx.financialPostingStatus = 'CANCELLED';
    await tx.save();

    await StockRequest.findByIdAndUpdate(tx.requestId, { status: REQUEST_STATUS.CANCELLED });

    await AuditService.log({
      transactionId: tx._id,
      requestId: tx.requestId,
      pharmacyId,
      userId,
      action: 'TRANSACTION_CANCELLED_STOCK_RELEASED',
      previousStatus: TRANSACTION_STATUS.ACCEPTED,
      newStatus: TRANSACTION_STATUS.CANCELLED,
      reason,
      details: { reason }
    });

    return tx;
  }
}

module.exports = TransactionService;
