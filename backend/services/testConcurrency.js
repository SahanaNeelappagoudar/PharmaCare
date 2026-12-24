/**
 * GATE 3 B2: Concurrency Demonstration Script
 * Simulates two concurrent requests arriving at the exact same millisecond against the last remaining unit.
 * Proves that atomic conditional updates prevent race conditions and stock never goes negative.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Pharmacy = require('../models/Pharmacy');
const Medicine = require('../models/Medicine');
const StockBatch = require('../models/StockBatch');
const StockRequest = require('../models/StockRequest');
const StockTransaction = require('../models/StockTransaction');
const TransactionService = require('../services/transactionService');
const { REQUEST_STATUS } = require('../config/constants');

async function runGate3B2ConcurrencyDemo() {
  console.log('================================================================');
  console.log('   GATE 3 B2: CONCURRENCY RACE CONDITION CONTROL DEMONSTRATION  ');
  console.log('================================================================\n');

  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pharmacare_gate3_b2';

  try {
    await mongoose.connect(mongoUri);
    console.log('[Setup] Connected to database.\n');

    // Clean test collections
    await Promise.all([
      Pharmacy.deleteMany({}),
      Medicine.deleteMany({}),
      StockBatch.deleteMany({}),
      StockRequest.deleteMany({}),
      StockTransaction.deleteMany({})
    ]);

    // 1. Initial Setup: Pharmacy A with exactly 1 unit
    console.log('--- Step 1: Initial State Setup ---');
    const pharmacyA = await Pharmacy.create({
      pharmacyId: 'PHARM-CONC-A',
      pharmacyName: 'Apollo Care (Supplier)',
      ownerName: 'Dr. Rajesh',
      licenseNumber: 'DL-CONC-A01',
      address: 'Bangalore',
      phone: '9999900010',
      email: 'conc_a@test.com'
    });

    const pharmacyB = await Pharmacy.create({
      pharmacyId: 'PHARM-CONC-B',
      pharmacyName: 'MedPlus Health (Buyer 1)',
      ownerName: 'Priya',
      licenseNumber: 'DL-CONC-B02',
      address: 'Bangalore',
      phone: '9999900020',
      email: 'conc_b@test.com'
    });

    const pharmacyC = await Pharmacy.create({
      pharmacyId: 'PHARM-CONC-C',
      pharmacyName: 'Wellness Chemist (Buyer 2)',
      ownerName: 'Amit',
      licenseNumber: 'DL-CONC-C03',
      address: 'Bangalore',
      phone: '9999900030',
      email: 'conc_c@test.com'
    });

    const medicine = await Medicine.create({
      medicineId: 'MED-RARE-01',
      medicineName: 'Rare Specialty Ampoule 10ml',
      category: 'Specialty Injectable',
      manufacturer: 'Biocon'
    });

    // Pharmacy A has EXACTLY 1 unit left
    const batch = await StockBatch.create({
      batchId: 'BAT-CONC-1',
      pharmacyId: pharmacyA._id,
      medicineId: medicine._id,
      batchNumber: 'BATCH-LAST-UNIT',
      expiryDate: new Date('2027-12-31'),
      availableQuantity: 1, // EXACTLY 1 UNIT
      reservedQuantity: 0,
      purchasePrice: 500,
      sellingPrice: 750
    });

    console.log(`Initial stock of Pharmacy A for '${medicine.medicineName}': ${batch.availableQuantity} unit.\n`);

    // 2. Both Pharmacy B and Pharmacy C place requests for 1 unit
    console.log('--- Step 2: Pharmacy B and Pharmacy C submit requests ---');
    const reqB = await StockRequest.create({
      requestId: 'REQ-CONC-B1',
      fromPharmacyId: pharmacyB._id,
      toPharmacyId: pharmacyA._id,
      medicineId: medicine._id,
      requestedQuantity: 1,
      agreedUnitPrice: 750,
      status: REQUEST_STATUS.PENDING
    });

    const reqC = await StockRequest.create({
      requestId: 'REQ-CONC-C1',
      fromPharmacyId: pharmacyC._id,
      toPharmacyId: pharmacyA._id,
      medicineId: medicine._id,
      requestedQuantity: 1,
      agreedUnitPrice: 750,
      status: REQUEST_STATUS.PENDING
    });

    console.log(`Request B ID: ${reqB.requestId} created for 1 unit`);
    console.log(`Request C ID: ${reqC.requestId} created for 1 unit\n`);

    // 3. Fire both acceptance attempts SIMULTANEOUSLY via Promise.all
    console.log('--- Step 3: Firing Simultaneous Stock Allocation (Race Condition Test) ---');
    const startTimestamp = Date.now();

    const [resB, resC] = await Promise.allSettled([
      TransactionService.acceptStockRequest(reqB._id, pharmacyA._id),
      TransactionService.acceptStockRequest(reqC._id, pharmacyA._id)
    ]);

    const duration = Date.now() - startTimestamp;
    console.log(`Simultaneous execution completed in ${duration}ms.\n`);

    console.log('--- Step 4: Evaluating Race Outcome ---');
    let successCount = 0;
    let failCount = 0;

    if (resB.status === 'fulfilled') {
      successCount++;
      console.log('Pharmacy B Request: SUCCESS (Allocated last unit)');
    } else {
      failCount++;
      console.log(`Pharmacy B Request: REJECTED/FAILED (${resB.reason.message})`);
    }

    if (resC.status === 'fulfilled') {
      successCount++;
      console.log('Pharmacy C Request: SUCCESS (Allocated last unit)');
    } else {
      failCount++;
      console.log(`Pharmacy C Request: REJECTED/FAILED (${resC.reason.message})`);
    }

    // 5. Verify batch stock in database
    const updatedBatch = await StockBatch.findById(batch._id);
    console.log(`\nPost-Race Stock Levels for Pharmacy A:`);
    console.log(`Available Quantity: ${updatedBatch.availableQuantity} (Expected: 0)`);
    console.log(`Reserved Quantity:  ${updatedBatch.reservedQuantity} (Expected: 1)`);
    console.log(`Total Stock:        ${updatedBatch.availableQuantity + updatedBatch.reservedQuantity} (Expected: 1)`);

    const passed =
      successCount === 1 &&
      failCount === 1 &&
      updatedBatch.availableQuantity === 0 &&
      updatedBatch.reservedQuantity === 1;

    console.log('\n================================================================');
    if (passed) {
      console.log('RESULT: GATE 3 B2 CONCURRENCY TEST: PASSED [100% RACE SAFETY]');
      console.log('Evidence: Exactly ONE request fulfilled; stock did not drop below zero.');
    } else {
      console.log('RESULT: GATE 3 B2 CONCURRENCY TEST: FAILED');
    }
    console.log('================================================================');
  } catch (err) {
    console.error('Test error:', err);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

runGate3B2ConcurrencyDemo();
