const mongoose = require('mongoose');
const FinancialLedger = require('../models/FinancialLedger');
const StockLedger = require('../models/StockLedger');
const { ACCOUNT_TYPES, MOVEMENT_TYPE, LEDGER_ENTRY_TYPE } = require('../config/constants');
const crypto = require('crypto');

class LedgerService {
  /**
   * Helper to generate unique Entry IDs
   */
  static generateEntryId(prefix = 'ENT') {
    return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  /**
   * Post Stock Movement entries (IN and OUT)
   */
  static async recordStockMovement({
    transactionId,
    pharmacyId,
    batchId,
    medicineId,
    movementType,
    quantity,
    notes = '',
    session = null
  }) {
    const entryId = this.generateEntryId('STK');
    const entry = new StockLedger({
      entryId,
      transactionId,
      pharmacyId,
      batchId,
      medicineId,
      movementType,
      quantity,
      notes,
      timestamp: new Date()
    });

    if (session) {
      return await entry.save({ session });
    }
    return await entry.save();
  }

  /**
   * Post balanced double-entry accounting records for a completed inter-pharmacy sale/purchase.
   *
   * Supplier (Seller):
   *   Debit:  ACCOUNTS_RECEIVABLE (Asset +)
   *   Credit: SALES_REVENUE       (Revenue +)
   *
   * Buyer (Purchaser):
   *   Debit:  INVENTORY_PURCHASE  (Expense/Asset +)
   *   Credit: ACCOUNTS_PAYABLE    (Liability +)
   */
  static async recordTransactionFinancials({
    transactionId,
    supplierPharmacyId,
    buyerPharmacyId,
    totalAmount,
    medicineName = 'Medicines',
    session = null
  }) {
    if (totalAmount <= 0) {
      throw new Error('Transaction financial amount must be positive');
    }

    const entries = [
      // Supplier Entry 1: Debit Accounts Receivable
      {
        entryId: this.generateEntryId('FIN-AR'),
        transactionId,
        pharmacyId: supplierPharmacyId,
        counterpartyPharmacyId: buyerPharmacyId,
        accountType: ACCOUNT_TYPES.ACCOUNTS_RECEIVABLE,
        debit: totalAmount,
        credit: 0,
        description: `Receivable from Pharmacy for sale of ${medicineName}`,
        timestamp: new Date()
      },
      // Supplier Entry 2: Credit Sales Revenue
      {
        entryId: this.generateEntryId('FIN-REV'),
        transactionId,
        pharmacyId: supplierPharmacyId,
        counterpartyPharmacyId: buyerPharmacyId,
        accountType: ACCOUNT_TYPES.SALES_REVENUE,
        debit: 0,
        credit: totalAmount,
        description: `Revenue earned from inter-pharmacy medicine supply`,
        timestamp: new Date()
      },
      // Buyer Entry 1: Debit Inventory Purchase
      {
        entryId: this.generateEntryId('FIN-PUR'),
        transactionId,
        pharmacyId: buyerPharmacyId,
        counterpartyPharmacyId: supplierPharmacyId,
        accountType: ACCOUNT_TYPES.INVENTORY_PURCHASE,
        debit: totalAmount,
        credit: 0,
        description: `Inventory received from supplier pharmacy`,
        timestamp: new Date()
      },
      // Buyer Entry 2: Credit Accounts Payable
      {
        entryId: this.generateEntryId('FIN-AP'),
        transactionId,
        pharmacyId: buyerPharmacyId,
        counterpartyPharmacyId: supplierPharmacyId,
        accountType: ACCOUNT_TYPES.ACCOUNTS_PAYABLE,
        debit: 0,
        credit: totalAmount,
        description: `Payable to supplier pharmacy for stock received`,
        timestamp: new Date()
      }
    ];

    if (session) {
      return await FinancialLedger.insertMany(entries, { session });
    }
    return await FinancialLedger.insertMany(entries);
  }

  /**
   * Post balanced double-entry accounting records for a Payment settlement.
   *
   * Payer (Buyer paying off debt):
   *   Debit:  ACCOUNTS_PAYABLE  (Liability -)
   *   Credit: CASH_BANK         (Asset -)
   *
   * Receiver (Supplier getting paid):
   *   Debit:  CASH_BANK            (Asset +)
   *   Credit: ACCOUNTS_RECEIVABLE  (Asset -)
   */
  static async recordPaymentFinancials({
    paymentId,
    transactionId = null,
    payerPharmacyId,
    receiverPharmacyId,
    amount,
    paymentMethod,
    referenceNumber,
    session = null
  }) {
    if (amount <= 0) {
      throw new Error('Payment amount must be greater than zero');
    }

    const entries = [
      // Payer Entry 1: Debit Accounts Payable
      {
        entryId: this.generateEntryId('PAY-AP'),
        transactionId,
        paymentId,
        pharmacyId: payerPharmacyId,
        counterpartyPharmacyId: receiverPharmacyId,
        accountType: ACCOUNT_TYPES.ACCOUNTS_PAYABLE,
        debit: amount,
        credit: 0,
        description: `Payment made via ${paymentMethod} (Ref: ${referenceNumber})`,
        timestamp: new Date()
      },
      // Payer Entry 2: Credit Cash/Bank
      {
        entryId: this.generateEntryId('PAY-CB'),
        transactionId,
        paymentId,
        pharmacyId: payerPharmacyId,
        counterpartyPharmacyId: receiverPharmacyId,
        accountType: ACCOUNT_TYPES.CASH_BANK,
        debit: 0,
        credit: amount,
        description: `Outflow of funds via ${paymentMethod} (Ref: ${referenceNumber})`,
        timestamp: new Date()
      },
      // Receiver Entry 1: Debit Cash/Bank
      {
        entryId: this.generateEntryId('REC-CB'),
        transactionId,
        paymentId,
        pharmacyId: receiverPharmacyId,
        counterpartyPharmacyId: payerPharmacyId,
        accountType: ACCOUNT_TYPES.CASH_BANK,
        debit: amount,
        credit: 0,
        description: `Payment received via ${paymentMethod} (Ref: ${referenceNumber})`,
        timestamp: new Date()
      },
      // Receiver Entry 2: Credit Accounts Receivable
      {
        entryId: this.generateEntryId('REC-AR'),
        transactionId,
        paymentId,
        pharmacyId: receiverPharmacyId,
        counterpartyPharmacyId: payerPharmacyId,
        accountType: ACCOUNT_TYPES.ACCOUNTS_RECEIVABLE,
        debit: 0,
        credit: amount,
        description: `Settlement of receivable via ${paymentMethod} (Ref: ${referenceNumber})`,
        timestamp: new Date()
      }
    ];

    if (session) {
      return await FinancialLedger.insertMany(entries, { session });
    }
    return await FinancialLedger.insertMany(entries);
  }

  /**
   * Calculate real-time financial balance for a pharmacy using MongoDB Aggregation
   * Calculates:
   * - Total Debits and Total Credits across all accounts
   * - Outstanding Receivables: Sum(Debit AR) - Sum(Credit AR)
   * - Outstanding Payables: Sum(Credit AP) - Sum(Debit AP)
   * - Net Position: Outstanding Receivables - Outstanding Payables
   */
  static async getPharmacyBalances(pharmacyId) {
    const pId = new mongoose.Types.ObjectId(pharmacyId);

    const aggregation = await FinancialLedger.aggregate([
      { $match: { pharmacyId: pId } },
      {
        $group: {
          _id: '$accountType',
          totalDebit: { $sum: '$debit' },
          totalCredit: { $sum: '$credit' }
        }
      }
    ]);

    let totalDebit = 0;
    let totalCredit = 0;
    let accountsReceivable = 0;
    let accountsPayable = 0;
    let salesRevenue = 0;
    let inventoryPurchases = 0;
    let cashBank = 0;

    for (const row of aggregation) {
      totalDebit += row.totalDebit;
      totalCredit += row.totalCredit;

      switch (row._id) {
        case ACCOUNT_TYPES.ACCOUNTS_RECEIVABLE:
          // Debit increases AR, Credit decreases AR (payments received)
          accountsReceivable = (row.totalDebit || 0) - (row.totalCredit || 0);
          break;
        case ACCOUNT_TYPES.ACCOUNTS_PAYABLE:
          // Credit increases AP, Debit decreases AP (payments made)
          accountsPayable = (row.totalCredit || 0) - (row.totalDebit || 0);
          break;
        case ACCOUNT_TYPES.SALES_REVENUE:
          salesRevenue = (row.totalCredit || 0) - (row.totalDebit || 0);
          break;
        case ACCOUNT_TYPES.INVENTORY_PURCHASE:
          inventoryPurchases = (row.totalDebit || 0) - (row.totalCredit || 0);
          break;
        case ACCOUNT_TYPES.CASH_BANK:
          cashBank = (row.totalDebit || 0) - (row.totalCredit || 0);
          break;
      }
    }

    return {
      pharmacyId: pharmacyId.toString(),
      totalDebit: Number(totalDebit.toFixed(2)),
      totalCredit: Number(totalCredit.toFixed(2)),
      isJournalBalanced: Math.abs(totalDebit - totalCredit) < 0.001,
      outstandingReceivables: Math.max(0, Number(accountsReceivable.toFixed(2))),
      outstandingPayables: Math.max(0, Number(accountsPayable.toFixed(2))),
      salesRevenue: Number(salesRevenue.toFixed(2)),
      inventoryPurchases: Number(inventoryPurchases.toFixed(2)),
      cashBankBalance: Number(cashBank.toFixed(2)),
      netBalance: Number((accountsReceivable - accountsPayable).toFixed(2))
    };
  }

  /**
   * Get outstanding balance specifically between two pharmacies
   */
  static async getCounterpartyBalance(pharmacyAId, pharmacyBId) {
    const aId = new mongoose.Types.ObjectId(pharmacyAId);
    const bId = new mongoose.Types.ObjectId(pharmacyBId);

    const aggregation = await FinancialLedger.aggregate([
      {
        $match: {
          pharmacyId: aId,
          counterpartyPharmacyId: bId
        }
      },
      {
        $group: {
          _id: '$accountType',
          totalDebit: { $sum: '$debit' },
          totalCredit: { $sum: '$credit' }
        }
      }
    ]);

    let receivableFromB = 0;
    let payableToB = 0;

    for (const row of aggregation) {
      if (row._id === ACCOUNT_TYPES.ACCOUNTS_RECEIVABLE) {
        receivableFromB = (row.totalDebit || 0) - (row.totalCredit || 0);
      } else if (row._id === ACCOUNT_TYPES.ACCOUNTS_PAYABLE) {
        payableToB = (row.totalCredit || 0) - (row.totalDebit || 0);
      }
    }

    return {
      pharmacyId: pharmacyAId.toString(),
      counterpartyPharmacyId: pharmacyBId.toString(),
      receivable: Math.max(0, Number(receivableFromB.toFixed(2))),
      payable: Math.max(0, Number(payableToB.toFixed(2))),
      netDue: Number((receivableFromB - payableToB).toFixed(2))
    };
  }

  /**
   * Create an auditable reversal or adjustment pair of financial ledger entries.
   * Never mutates or deletes existing posted ledger records.
   */
  static async recordReversalEntry({
    referenceEntryId,
    offsetAccountType,
    reason,
    authorizedBy
  }) {
    if (!referenceEntryId || !reason || !reason.trim()) {
      throw new Error('Reference entry ID and adjustment reason are required');
    }

    const original = await FinancialLedger.findById(referenceEntryId);
    if (!original) {
      throw new Error('Referenced financial ledger entry not found');
    }

    const targetAccount = offsetAccountType || original.accountType;
    const isDebitOriginal = original.debit > 0;
    const amount = isDebitOriginal ? original.debit : original.credit;

    // Reverse original line & post balanced offsetting entry
    const entries = [
      {
        entryId: this.generateEntryId('REV-1'),
        entryType: LEDGER_ENTRY_TYPE.REVERSAL,
        referenceEntryId: original._id,
        transactionId: original.transactionId || null,
        paymentId: original.paymentId || null,
        pharmacyId: original.pharmacyId,
        counterpartyPharmacyId: original.counterpartyPharmacyId || null,
        accountType: original.accountType,
        debit: isDebitOriginal ? 0 : amount,
        credit: isDebitOriginal ? amount : 0,
        description: `Reversal of ${original.entryId}: ${reason.trim()}`,
        reason: reason.trim(),
        authorizedBy,
        timestamp: new Date()
      },
      {
        entryId: this.generateEntryId('ADJ-2'),
        entryType: LEDGER_ENTRY_TYPE.ADJUSTMENT,
        referenceEntryId: original._id,
        transactionId: original.transactionId || null,
        paymentId: original.paymentId || null,
        pharmacyId: original.pharmacyId,
        counterpartyPharmacyId: original.counterpartyPharmacyId || null,
        accountType: targetAccount === original.accountType ? ACCOUNT_TYPES.CASH_BANK : targetAccount,
        debit: isDebitOriginal ? amount : 0,
        credit: isDebitOriginal ? 0 : amount,
        description: `Offsetting adjustment for ${original.entryId}: ${reason.trim()}`,
        reason: reason.trim(),
        authorizedBy,
        timestamp: new Date()
      }
    ];

    return await FinancialLedger.insertMany(entries);
  }
}

module.exports = LedgerService;
