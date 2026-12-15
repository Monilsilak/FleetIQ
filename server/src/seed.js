import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDb } from './config/db.js';
import User from './models/User.js';
import Branch from './models/Branch.js';
import Vehicle from './models/Vehicle.js';
import Booking from './models/Booking.js';
import MaintenanceRecord from './models/MaintenanceRecord.js';
import PaymentTransaction from './models/PaymentTransaction.js';
import InspectionLog from './models/InspectionLog.js';
import { computePricing, toPaise } from './services/pricingService.js';
import { runWatchdog } from './services/fleetHealthService.js';

const DAY = 86400000;
const HOUR = 3600000;
const now = Date.now();
const d = (days) => new Date(now + days * DAY);
const h = (hours) => new Date(now + hours * HOUR);
const hash = (p) => bcrypt.hashSync(p, 10);

async function seed() {
  await connectDb();
  if ((await User.estimatedDocumentCount()) > 0 && !process.argv.includes('--force')) {
    console.error('The database already contains users. Seeding ERASES everything. Re-run with --force if you really want that:\n  npm run seed -- --force');
    await mongoose.disconnect();
    process.exit(1);
  }
  await Promise.all([User, Branch, Vehicle, Booking, MaintenanceRecord, PaymentTransaction, InspectionLog].map((m) => m.deleteMany({})));

  const [vadodara, ahmedabad] = await Branch.create([
    { name: 'Vadodara Central', code: 'VAD', city: 'Vadodara', address: 'Alkapuri, Vadodara', location: { type: 'Point', coordinates: [73.1812, 22.3072] }, defaultBufferMinutes: 60 },
    { name: 'Ahmedabad Airport Hub', code: 'AMD', city: 'Ahmedabad', address: 'SVPI Airport, Ahmedabad', location: { type: 'Point', coordinates: [72.6347, 23.0772] }, defaultBufferMinutes: 90 },
  ]);

  const verifiedKyc = (n) => ({
    status: 'verified', reviewedAt: new Date(),
    documents: [
      { type: 'driving_license', number: `GJ06-2020-00${n}1234`, fileUrl: '/uploads/kyc/demo-license.png', expiryDate: d(900) },
      { type: 'id_proof', number: `ABCDE123${n}F`, fileUrl: '/uploads/kyc/demo-id.png', expiryDate: undefined },
    ],
  });

  const [admin, inspector, customer, customer2] = await User.create([
    { name: 'Demo Admin', email: 'admin@fleet.test', passwordHash: hash('Admin@123'), role: 'admin', branch: vadodara._id },
    { name: 'Demo Inspector', email: 'inspector@fleet.test', passwordHash: hash('Inspector@123'), role: 'inspector', branch: vadodara._id },
    { name: 'Demo Customer', email: 'customer@fleet.test', phone: '+919800000001', passwordHash: hash('Customer@123'), role: 'customer', kyc: verifiedKyc(1) },
    {
      name: 'Pending KYC Customer', email: 'pending@fleet.test', phone: '+919800000002', passwordHash: hash('Customer@123'), role: 'customer',
      kyc: { status: 'pending', documents: [
        { type: 'driving_license', number: 'GJ06-2021-0099999', fileUrl: '/uploads/kyc/demo-license.png', expiryDate: d(700) },
        { type: 'id_proof', number: 'PQRST9999Z', fileUrl: '/uploads/kyc/demo-id.png' },
      ] },
    },
  ]);

  const base = { branch: vadodara._id, insuranceExpiry: d(200), pucExpiry: d(120), permitExpiry: d(300) };
  const vehicles = await Vehicle.create([
    { ...base, plateNumber: 'GJ06AB1001', make: 'Maruti', model: 'Swift', year: 2023, category: 'hatchback', seats: 5, fuelType: 'Petrol', hourlyRate: 120, dailyRate: 1800, securityDeposit: 5000, odometerKm: 18200, nextServiceKm: 20000, nextServiceDate: d(60) },
    { ...base, plateNumber: 'GJ06AB1002', make: 'Hyundai', model: 'Creta', year: 2023, category: 'suv', seats: 5, fuelType: 'Diesel', hourlyRate: 220, dailyRate: 3200, securityDeposit: 8000, odometerKm: 32100, nextServiceKm: 40000, nextServiceDate: d(90) },
    { ...base, plateNumber: 'GJ06AB1003', make: 'Toyota', model: 'Innova Hycross', year: 2024, category: 'muv', seats: 7, fuelType: 'Hybrid', hourlyRate: 300, dailyRate: 4500, securityDeposit: 10000, odometerKm: 9800, nextServiceKm: 15000 },
    { ...base, plateNumber: 'GJ06EV2001', make: 'Tata', model: 'Nexon EV', year: 2024, category: 'suv', seats: 5, fuelType: 'EV', batteryCapacityKwh: 40.5, currentChargePercent: 92, estimatedRangeKm: 300, connectorType: 'CCS2', hourlyRate: 200, dailyRate: 2900, securityDeposit: 8000, odometerKm: 7600, extraKmRate: 8 },
    { ...base, plateNumber: 'GJ06EV2002', make: 'MG', model: 'ZS EV', year: 2023, category: 'suv', seats: 5, fuelType: 'EV', batteryCapacityKwh: 50.3, currentChargePercent: 78, estimatedRangeKm: 380, connectorType: 'CCS2', hourlyRate: 250, dailyRate: 3600, securityDeposit: 9000, odometerKm: 14500, extraKmRate: 9 },
    { ...base, branch: ahmedabad._id, plateNumber: 'GJ01CD3001', make: 'Honda', model: 'City', year: 2022, category: 'sedan', seats: 5, fuelType: 'Petrol', hourlyRate: 170, dailyRate: 2500, securityDeposit: 6000, odometerKm: 41200, nextServiceKm: 45000 },
    { ...base, branch: ahmedabad._id, plateNumber: 'GJ01CD3002', make: 'Tata', model: 'Tigor EV', year: 2024, category: 'sedan', seats: 5, fuelType: 'EV', batteryCapacityKwh: 26, currentChargePercent: 65, estimatedRangeKm: 250, connectorType: 'CCS2', hourlyRate: 150, dailyRate: 2200, securityDeposit: 6000, odometerKm: 5200 },
    // Demonstrates the watchdog: expired insurance => blocked from booking.
    { ...base, insuranceExpiry: d(-5), plateNumber: 'GJ06XX9001', make: 'Maruti', model: 'Ertiga', year: 2021, category: 'muv', seats: 7, fuelType: 'Petrol', hourlyRate: 180, dailyRate: 2600, securityDeposit: 6000, odometerKm: 61000 },
    // Demonstrates service-by-km overdue.
    { ...base, plateNumber: 'GJ06XX9002', make: 'Mahindra', model: 'Thar', year: 2022, category: 'suv', seats: 4, fuelType: 'Diesel', hourlyRate: 260, dailyRate: 3800, securityDeposit: 10000, odometerKm: 30250, nextServiceKm: 30000 },
  ]);
  const [swift, creta, , nexon, zsev, , , ,] = vehicles;

  await MaintenanceRecord.create([
    { vehicle: creta._id, type: 'routine_service', critical: false, status: 'scheduled', scheduledFor: d(20), vendor: 'Authorized Service Center' },
    { vehicle: zsev._id, type: 'brake', critical: true, status: 'scheduled', scheduledFor: d(-1), vendor: 'MG Workshop', notes: 'Brake pads worn - critical' },
  ]);

  // Helper: build a booking with pricing from the real calculator.
  const makeBooking = async ({ vehicle, customerId, start, end, status, paid = false, tier = 'Standard', km = 150, extra = {} }) => {
    const pricing = computePricing({ vehicle, startAt: start, endAt: end, estimatedKm: km, insuranceTier: tier });
    const b = await Booking.create({
      customer: customerId, vehicle: vehicle._id, branch: vehicle.branch, startAt: start, endAt: end, bufferMinutes: 60,
      insuranceTier: tier, estimatedKm: km, pricing, status, paymentStatus: paid ? 'paid' : 'unpaid',
      holdExpiresAt: status === 'pending' ? new Date(now + 15 * 60000) : undefined, ...extra,
    });
    if (paid) {
      await PaymentTransaction.create({
        booking: b._id, user: customerId, kind: 'payment', amountPaise: toPaise(pricing.grandTotal), razorpayOrderId: `order_SEED${b.reference}`,
        razorpayPaymentId: `pay_SEED${b.reference}`, status: 'captured', simulated: true,
      });
      b.razorpayOrderId = `order_SEED${b.reference}`;
      await b.save();
    }
    return b;
  };

  // Active trip returning soon with a tight back-to-back booking => shows a Late-Return Risk alert.
  const active = await makeBooking({ vehicle: swift, customerId: customer._id, start: h(-22), end: h(1.5), status: 'active', paid: true, extra: { actualPickupAt: h(-22) } });
  await makeBooking({ vehicle: swift, customerId: customer2._id, start: h(3), end: h(30), status: 'confirmed', paid: true });

  // Confirmed, paid, waiting for pickup (inspection + start from the dashboard).
  await makeBooking({ vehicle: nexon, customerId: customer._id, start: h(5), end: h(53), status: 'confirmed', paid: true, km: 260 });

  // Completed trip in the past.
  await makeBooking({ vehicle: creta, customerId: customer._id, start: d(-6), end: d(-4), status: 'completed', paid: true, extra: { actualPickupAt: d(-6), actualReturnAt: d(-4) } });

  void active; void admin; void inspector;
  const wd = await runWatchdog();
  console.log('[seed] watchdog:', wd);
  console.log(`[seed] done: ${vehicles.length} vehicles, 2 branches, 4 users`);
  console.log('[seed] logins -> admin@fleet.test / Admin@123 | inspector@fleet.test / Inspector@123 | customer@fleet.test / Customer@123');
  await mongoose.disconnect();
}

seed().catch((e) => { console.error(e); process.exit(1); });
