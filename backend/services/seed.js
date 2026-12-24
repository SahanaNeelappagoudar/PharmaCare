require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const Pharmacy = require('../models/Pharmacy');
const User = require('../models/User');
const Medicine = require('../models/Medicine');
const StockBatch = require('../models/StockBatch');
const StockRequest = require('../models/StockRequest');
const StockTransaction = require('../models/StockTransaction');
const StockLedger = require('../models/StockLedger');
const FinancialLedger = require('../models/FinancialLedger');
const Payment = require('../models/Payment');
const AuditLog = require('../models/AuditLog');
const LedgerService = require('../services/ledgerService');
const {
  ROLES,
  VERIFICATION_STATUS,
  ACCOUNT_STATUS,
  REQUEST_STATUS,
  TRANSACTION_STATUS,
  MOVEMENT_TYPE
} = require('../config/constants');

const seedData = async () => {
  try {
    const connStr = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pharmacare_ledger';
    await mongoose.connect(connStr);
    console.log('[Seed] Connected to MongoDB');

    // Clean existing database
    await Promise.all([
      Pharmacy.deleteMany({}),
      User.deleteMany({}),
      Medicine.deleteMany({}),
      StockBatch.deleteMany({}),
      StockRequest.deleteMany({}),
      StockTransaction.deleteMany({}),
      StockLedger.deleteMany({}),
      FinancialLedger.deleteMany({}),
      Payment.deleteMany({}),
      AuditLog.deleteMany({})
    ]);
    console.log('[Seed] Cleaned existing collections');

    const salt = await bcrypt.genSalt(10);
    const commonPasswordHash = await bcrypt.hash('Pharmacy@123', salt);
    const adminPasswordHash = await bcrypt.hash('Admin@123', salt);

    // 1. Create System Admin
    const adminUser = await User.create({
      userId: 'USR-ADMIN-001',
      name: 'PharmaCare Drug Regulator',
      email: 'admin@pharmacare.com',
      passwordHash: adminPasswordHash,
      role: ROLES.SYSTEM_ADMIN
    });

    // 2. Create Pharmacies
    const pharmacyA = await Pharmacy.create({
      pharmacyId: 'PHARM-APOLLO-001',
      pharmacyName: 'Apollo Care Pharmacy',
      ownerName: 'Dr. Rajesh Kumar',
      licenseNumber: 'DL-KA-2024-001',
      address: '102 Indiranagar 100ft Road, Bangalore, Karnataka',
      phone: '+91 98765 43210',
      email: 'apollo@pharmacare.com',
      verificationStatus: VERIFICATION_STATUS.VERIFIED,
      accountStatus: ACCOUNT_STATUS.ACTIVE
    });

    const pharmacyB = await Pharmacy.create({
      pharmacyId: 'PHARM-MEDPLUS-002',
      pharmacyName: 'MedPlus Health Chemist',
      ownerName: 'Priya Sharma',
      licenseNumber: 'DL-KA-2024-002',
      address: '45 Koramangala 4th Block, Bangalore, Karnataka',
      phone: '+91 98450 12345',
      email: 'medplus@pharmacare.com',
      verificationStatus: VERIFICATION_STATUS.VERIFIED,
      accountStatus: ACCOUNT_STATUS.ACTIVE
    });

    const pharmacyC = await Pharmacy.create({
      pharmacyId: 'PHARM-WELLNESS-003',
      pharmacyName: 'Wellness Life Chemist',
      ownerName: 'Amit Patel',
      licenseNumber: 'DL-KA-2024-003',
      address: '88 HSR Layout Sector 1, Bangalore, Karnataka',
      phone: '+91 97412 88990',
      email: 'wellness@pharmacare.com',
      verificationStatus: VERIFICATION_STATUS.VERIFIED,
      accountStatus: ACCOUNT_STATUS.ACTIVE
    });

    // 3. Create Pharmacy Users
    await User.create([
      {
        userId: 'USR-APOLLO-OWNER',
        pharmacyId: pharmacyA._id,
        name: 'Dr. Rajesh Kumar (Owner)',
        email: 'apollo@pharmacare.com',
        passwordHash: commonPasswordHash,
        role: ROLES.PHARMACY_OWNER
      },
      {
        userId: 'USR-MEDPLUS-OWNER',
        pharmacyId: pharmacyB._id,
        name: 'Priya Sharma (Owner)',
        email: 'medplus@pharmacare.com',
        passwordHash: commonPasswordHash,
        role: ROLES.PHARMACY_OWNER
      },
      {
        userId: 'USR-WELLNESS-OWNER',
        pharmacyId: pharmacyC._id,
        name: 'Amit Patel (Owner)',
        email: 'wellness@pharmacare.com',
        passwordHash: commonPasswordHash,
        role: ROLES.PHARMACY_OWNER
      }
    ]);

    // 4. Create Master Medicines
    const medicines = await Medicine.create([
      {
        medicineId: 'MED-PCM-650',
        medicineName: 'Paracetamol 650mg (Dolo)',
        category: 'Analgesics / Antipyretic',
        manufacturer: 'Micro Labs Ltd',
        description: 'For fever, pain relief and body aches. Standard Schedule H.',
        isTransferEligible: true
      },
      {
        medicineId: 'MED-AMX-500',
        medicineName: 'Amoxicillin 500mg (Augmentin)',
        category: 'Antibiotics',
        manufacturer: 'GSK Pharmaceuticals',
        description: 'Broad-spectrum penicillin antibiotic.',
        isTransferEligible: true
      },
      {
        medicineId: 'MED-AZI-500',
        medicineName: 'Azithromycin 500mg (Azithral)',
        category: 'Antibiotics',
        manufacturer: 'Alembic Pharmaceuticals',
        description: 'Macrolide antibiotic for respiratory tract infections.',
        isTransferEligible: true
      },
      {
        medicineId: 'MED-PAN-40',
        medicineName: 'Pantoprazole 40mg (Pan-40)',
        category: 'Gastrointestinal',
        manufacturer: 'Alkem Laboratories',
        description: 'Proton-pump inhibitor for acid reflux and GERD.',
        isTransferEligible: true
      },
      {
        medicineId: 'MED-MET-500',
        medicineName: 'Metformin 500mg (Glycomet)',
        category: 'Antidiabetic',
        manufacturer: 'USV Pvt Ltd',
        description: 'First-line medication for type 2 diabetes management.',
        isTransferEligible: true
      },
      {
        medicineId: 'MED-CET-10',
        medicineName: 'Cetirizine 10mg (Cetzine)',
        category: 'Antihistamines',
        manufacturer: 'Dr. Reddy’s Laboratories',
        description: 'Anti-allergy medication for rhinitis and urticaria.',
        isTransferEligible: true
      },
      {
        medicineId: 'MED-X-MORPH',
        medicineName: 'Morphine Sulphate 10mg',
        category: 'Schedule X Narcotics',
        manufacturer: 'Govt Opium & Alkaloid Factory',
        description: 'Strictly restricted Schedule X narcotic. Not transferable without drug controller permit.',
        isTransferEligible: false
      }
    ]);

    const medMap = {};
    medicines.forEach(m => { medMap[m.medicineId] = m; });

    // 5. Create Batches for FEFO Demonstration
    // Pharmacy A: 3 distinct batches of Paracetamol with different expiry dates
    // Batch 101: Expiry Jan 2027 (Earlier)
    // Batch 102: Expiry Mar 2027 (Middle)
    // Batch 103: Expiry Jun 2027 (Later)
    const batchA101 = await StockBatch.create({
      batchId: 'BAT-A-101',
      pharmacyId: pharmacyA._id,
      medicineId: medMap['MED-PCM-650']._id,
      batchNumber: 'BATCH-PCM-101',
      expiryDate: new Date('2027-01-15'),
      availableQuantity: 100,
      reservedQuantity: 0,
      purchasePrice: 18.00,
      sellingPrice: 25.00
    });

    const batchA102 = await StockBatch.create({
      batchId: 'BAT-A-102',
      pharmacyId: pharmacyA._id,
      medicineId: medMap['MED-PCM-650']._id,
      batchNumber: 'BATCH-PCM-102',
      expiryDate: new Date('2027-03-20'),
      availableQuantity: 100,
      reservedQuantity: 0,
      purchasePrice: 19.00,
      sellingPrice: 26.00
    });

    const batchA103 = await StockBatch.create({
      batchId: 'BAT-A-103',
      pharmacyId: pharmacyA._id,
      medicineId: medMap['MED-PCM-650']._id,
      batchNumber: 'BATCH-PCM-103',
      expiryDate: new Date('2027-06-30'),
      availableQuantity: 100,
      reservedQuantity: 0,
      purchasePrice: 20.00,
      sellingPrice: 28.00
    });

    // Pharmacy A: Additional medicines
    await StockBatch.create([
      {
        batchId: 'BAT-A-201',
        pharmacyId: pharmacyA._id,
        medicineId: medMap['MED-AMX-500']._id,
        batchNumber: 'BATCH-AMX-201',
        expiryDate: new Date('2026-12-10'),
        availableQuantity: 80,
        reservedQuantity: 0,
        purchasePrice: 42.00,
        sellingPrice: 58.00
      },
      {
        batchId: 'BAT-A-301',
        pharmacyId: pharmacyA._id,
        medicineId: medMap['MED-AZI-500']._id,
        batchNumber: 'BATCH-AZI-301',
        expiryDate: new Date('2026-11-25'),
        availableQuantity: 50,
        reservedQuantity: 0,
        purchasePrice: 70.00,
        sellingPrice: 95.00
      }
    ]);

    // Pharmacy B: Inventory
    const batchB105 = await StockBatch.create({
      batchId: 'BAT-B-105',
      pharmacyId: pharmacyB._id,
      medicineId: medMap['MED-PCM-650']._id,
      batchNumber: 'BATCH-PCM-B05',
      expiryDate: new Date('2027-02-15'),
      availableQuantity: 20,
      reservedQuantity: 0,
      purchasePrice: 20.00,
      sellingPrice: 26.00
    });

    await StockBatch.create({
      batchId: 'BAT-B-401',
      pharmacyId: pharmacyB._id,
      medicineId: medMap['MED-PAN-40']._id,
      batchNumber: 'BATCH-PAN-401',
      expiryDate: new Date('2026-08-15'),
      availableQuantity: 60,
      reservedQuantity: 0,
      purchasePrice: 38.00,
      sellingPrice: 52.00
    });

    // Pharmacy C: Inventory
    await StockBatch.create([
      {
        batchId: 'BAT-C-501',
        pharmacyId: pharmacyC._id,
        medicineId: medMap['MED-CET-10']._id,
        batchNumber: 'BATCH-CET-501',
        expiryDate: new Date('2026-10-30'),
        availableQuantity: 120,
        reservedQuantity: 0,
        purchasePrice: 14.00,
        sellingPrice: 22.00
      },
      {
        batchId: 'BAT-C-601',
        pharmacyId: pharmacyC._id,
        medicineId: medMap['MED-MET-500']._id,
        batchNumber: 'BATCH-MET-601',
        expiryDate: new Date('2026-09-15'),
        availableQuantity: 90,
        reservedQuantity: 0,
        purchasePrice: 24.00,
        sellingPrice: 35.00
      }
    ]);

    // 6. Create a completed historical transaction between Pharmacy A (Supplier) and Pharmacy B (Buyer)
    // 50 strips of Amoxicillin @ ₹50 = ₹2,500
    const histReq = await StockRequest.create({
      requestId: 'REQ-HIST-001',
      fromPharmacyId: pharmacyB._id,
      toPharmacyId: pharmacyA._id,
      medicineId: medMap['MED-AMX-500']._id,
      requestedQuantity: 50,
      agreedUnitPrice: 50.00,
      status: REQUEST_STATUS.ACCEPTED,
      notes: 'Initial monthly stock requirement for clinic dispensary'
    });

    const histTx = await StockTransaction.create({
      transactionId: 'TXN-HIST-001',
      requestId: histReq._id,
      fromPharmacyId: pharmacyA._id,
      toPharmacyId: pharmacyB._id,
      medicineId: medMap['MED-AMX-500']._id,
      batchDetails: [{
        batchId: batchA101._id,
        batchNumber: 'BATCH-AMX-HIST',
        quantity: 50,
        expiryDate: new Date('2027-01-10'),
        unitPrice: 50.00
      }],
      quantity: 50,
      unitPrice: 50.00,
      totalAmount: 2500.00,
      status: TRANSACTION_STATUS.COMPLETED,
      dispatchedAt: new Date(Date.now() - 3600000 * 48),
      receivedAt: new Date(Date.now() - 3600000 * 24),
      completedAt: new Date(Date.now() - 3600000 * 24)
    });

    // Stock ledger entries for historical transaction
    await StockLedger.create([
      {
        entryId: 'STK-HIST-001-OUT',
        transactionId: histTx._id,
        pharmacyId: pharmacyA._id,
        batchId: batchA101._id,
        medicineId: medMap['MED-AMX-500']._id,
        movementType: MOVEMENT_TYPE.OUT,
        quantity: 50,
        notes: 'Stock dispatched to MedPlus Health Chemist',
        timestamp: histTx.dispatchedAt
      },
      {
        entryId: 'STK-HIST-001-IN',
        transactionId: histTx._id,
        pharmacyId: pharmacyB._id,
        batchId: batchB105._id,
        medicineId: medMap['MED-AMX-500']._id,
        movementType: MOVEMENT_TYPE.IN,
        quantity: 50,
        notes: 'Stock received from Apollo Care Pharmacy',
        timestamp: histTx.receivedAt
      }
    ]);

    // Financial ledger entries for historical transaction (₹2,500)
    await LedgerService.recordTransactionFinancials({
      transactionId: histTx._id,
      supplierPharmacyId: pharmacyA._id,
      buyerPharmacyId: pharmacyB._id,
      totalAmount: 2500.00,
      medicineName: 'Amoxicillin 500mg'
    });

    // MedPlus pays ₹1,000 partial payment to Apollo Care
    const histPayment = await Payment.create({
      paymentId: 'PAY-HIST-001',
      transactionId: histTx._id,
      payerPharmacyId: pharmacyB._id,
      receiverPharmacyId: pharmacyA._id,
      amount: 1000.00,
      paymentMethod: 'UPI',
      referenceNumber: 'UPI/2026/88491028',
      paymentDate: new Date(Date.now() - 3600000 * 12),
      paymentStatus: 'COMPLETED',
      notes: 'Partial settlement for Amoxicillin supply'
    });

    await LedgerService.recordPaymentFinancials({
      paymentId: histPayment._id,
      transactionId: histTx._id,
      payerPharmacyId: pharmacyB._id,
      receiverPharmacyId: pharmacyA._id,
      amount: 1000.00,
      paymentMethod: 'UPI',
      referenceNumber: 'UPI/2026/88491028'
    });

    console.log('[Seed] Data seeded successfully!');
    console.log('--------------------------------------------------');
    console.log('Admin Account:    admin@pharmacare.com / Admin@123');
    console.log('Pharmacy A:       apollo@pharmacare.com / Pharmacy@123');
    console.log('Pharmacy B:       medplus@pharmacare.com / Pharmacy@123');
    console.log('Pharmacy C:       wellness@pharmacare.com / Pharmacy@123');
    console.log('--------------------------------------------------');

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('[Seed Error]:', error);
    process.exit(1);
  }
};

seedData();
