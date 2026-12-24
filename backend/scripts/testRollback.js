/**
 * GATE 3 B1: Rollback Demonstration Script
 * Simulates a two-phase stock transfer where Phase 1 succeeds and Phase 2 fails,
 * proving that MongoDB database transactions abort cleanly and leave zero partial records.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Pharmacy = require('../models/Pharmacy');
const Medicine = require('../models/Medicine');
const StockBatch = require('../models/StockBatch');
const StockRequest = require('../models/StockRequest');
const StockTransaction = require('../models/StockTransaction');
const StockLedger = require('../models/StockLedger');
const FinancialLedger = require('../models/FinancialLedger');
const TransactionService = require('../services/transactionService');
const { TRANSACTION_STATUS, REQUEST_STATUS } = require('../config/constants');

async function runGate3B1RollbackDemo() {
  console.log('================================================================');
  console.log('   GATE 3 B1: TWO-PART STOCK POSTING & ATOMIC ROLLBACK DEMO     ');
  console.log('================================================================\n');

  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pharmacare_gate3_b1';

  try {
    await mongoose.connect(mongoUri);
    console.log('[Setup] Connected to database with transaction capabilities.\n');

    // Clean test collections
    await Promise.all([
      Pharmacy.deleteMany({}),
      Medicine.deleteMany({}),
      StockBatch.deleteMany({}),
      StockRequest.deleteMany({}),
      StockTransaction.deleteMany({}),
      StockLedger.deleteMany({}),
      FinancialLedger.deleteMany({})
    ]);

    // 1. Initial Data Setup
    console.log('--- Step 1: Initial Data Setup ---');
    const pharmacyA = await Pharmacy.create({
      pharmacyId: 'PHARM-ROLL-A',
      pharmacyName: 'Apollo Care (Supplier)',
      ownerName: 'Dr. Rajesh',
      licenseNumber: 'DL-ROLL-A01',
      address: 'Bangalore',
      phone: '9999900001',
      email: 'roll_a@test.com'
    });

    const pharmacyB = await Pharmacy.create({
      pharmacyId: 'PHARM-ROLL-B',
      pharmacyName: 'MedPlus Health (Buyer)',
      ownerName: 'Priya',
      licenseNumber: 'DL-ROLL-B02',
      address: 'Bangalore',
      phone: '9999900002',
      email: 'roll_b@test.com'
    });

    const medicine = await Medicine.create({
      medicineId: 'MED-PCM-DEMO',
      medicineName: 'Paracetamol 650mg',
      category: 'Analgesics',
      manufacturer: 'Micro Labs'
    });

    // Pharmacy A starts with exactly 100 strips
    const batchA = await StockBatch.create({
      batchId: 'BAT-ROLL-A1',
      pharmacyId: pharmacyA._id,
      medicineId: medicine._id,
      batchNumber: 'BATCH-ROLL-101',
      expiryDate: new Date('2027-01-01'),
      availableQuantity: 100,
      reservedQuantity: 0,
      purchasePrice: 20,
      sellingPrice: 25
    });

    // Pharmacy B starts with exactly 20 strips
    const batchB = await StockBatch.create({
      batchId: 'BAT-ROLL-B1',
      pharmacyId: pharmacyB._id,
      medicineId: medicine._id,
      batchNumber: 'BATCH-ROLL-B1',
      expiryDate: new Date('2027-01-01'),
      availableQuantity: 20,
      reservedQuantity: 0,
      purchasePrice: 20,
      sellingPrice: 25
    });

    console.log(`Initial Stock Pharmacy A: ${batchA.availableQuantity} strips`);
    console.log(`Initial Stock Pharmacy B: ${batchB.availableQuantity} strips\n`);

    // 2. Prepare transaction of 30 strips
    console.log('--- Step 2: Request & Dispatch 30 strips from A to B ---');
    const req = await StockRequest.create({
      requestId: 'REQ-ROLL-01',
      fromPharmacyId: pharmacyB._id,
      toPharmacyId: pharmacyA._id,
      medicineId: medicine._id,
      requestedQuantity: 30,
      agreedUnitPrice: 25,
      status: REQUEST_STATUS.PENDING
    });

    // Accept and reserve stock
    const { transaction } = await TransactionService.acceptStockRequest(req._id, pharmacyA._id);
    await TransactionService.dispatchTransaction(transaction._id, pharmacyA._id);
    console.log(`Transaction ID: ${transaction.transactionId} marked as DISPATCHED.\n`);

    // 3. Simulate failure in two-phase commit
    console.log('--- Step 3: Executing Receipt with Failure Injection Hook ---');
    console.log('Part 1: Deduct Pharmacy A reserved stock -> SUCCEEDS inside transaction session');
    console.log('Part 2: Add Pharmacy B stock -> DELIBERATELY FAILS (Injected Error)');
    console.log('Part 3: session.abortTransaction() triggered!\n');

    let errorCaught = null;
    try {
      await TransactionService.receiveAndCompleteTransaction({
        transactionId: transaction._id,
        buyerPharmacyId: pharmacyB._id,
        injectFailure: true // Gate 3 B1 trigger
      });
    } catch (err) {
      errorCaught = err.message;
      console.log(`[Transaction Aborted]: ${err.message}\n`);
    }

    // 4. Verify Database Integrity Post-Rollback
    console.log('--- Step 4: Verification of Database State Post-Rollback ---');
    const verifyBatchA = await StockBatch.findById(batchA._id);
    const verifyBatchB = await StockBatch.findById(batchB._id);
    const verifyStockLedger = await StockLedger.find({ transactionId: transaction._id });
    const verifyFinLedger = await FinancialLedger.find({ transactionId: transaction._id });
    const verifyTx = await StockTransaction.findById(transaction._id);

    const totalStockA = verifyBatchA.availableQuantity + verifyBatchA.reservedQuantity;
    const totalStockB = verifyBatchB.availableQuantity;

    console.log(`Pharmacy A Stock: Available=${verifyBatchA.availableQuantity}, Reserved=${verifyBatchA.reservedQuantity} => Total = ${totalStockA} strips (Expected: 100)`);
    console.log(`Pharmacy B Stock: Available=${verifyBatchB.availableQuantity} => Total = ${totalStockB} strips (Expected: 20)`);
    console.log(`Stock Ledger entries remaining for failed posting: ${verifyStockLedger.length} (Expected: 0)`);
    console.log(`Financial Ledger entries remaining for failed posting: ${verifyFinLedger.length} (Expected: 0)`);
    console.log(`Transaction status remains: ${verifyTx.status} (Expected: DISPATCHED, not COMPLETED)\n`);

    const passed =
      errorCaught !== null &&
      totalStockA === 100 &&
      totalStockB === 20 &&
      verifyStockLedger.length === 0 &&
      verifyFinLedger.length === 0 &&
      verifyTx.status === TRANSACTION_STATUS.DISPATCHED;

    console.log('================================================================');
    if (passed) {
      console.log('RESULT: GATE 3 B1 ROLLBACK TEST: PASSED [100% ATOMIC SAFETY]');
    } else {
      console.log('RESULT: GATE 3 B1 ROLLBACK TEST: FAILED');
    }
    console.log('================================================================');
  } catch (err) {
    console.error('Test error:', err);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

runGate3B1RollbackDemo();
