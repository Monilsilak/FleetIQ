// Usage (from the server folder, with MONGO_URI pointing at the target database):
//   node src/scripts/createAdmin.js admin@example.com "StrongPassw0rd!" "Full Name"
//   add --reset to change the password / role of an account that already exists
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDb } from '../config/db.js';
import User from '../models/User.js';

const args = process.argv.slice(2);
const reset = args.includes('--reset');
const [emailArg, password, nameArg] = args.filter((a) => a !== '--reset');
const email = (emailArg || '').trim().toLowerCase();

if (!/^\S+@\S+\.\S+$/.test(email) || !password || password.length < 8) {
  console.error('Usage: node src/scripts/createAdmin.js <email> <password (8+ chars)> ["Full Name"] [--reset]');
  process.exit(1);
}

try {
  await connectDb();
  const existing = await User.findOne({ email });
  const passwordHash = await bcrypt.hash(password, 10);
  if (existing && !reset) {
    console.error(`${email} already exists. Re-run with --reset to set this password and make it an admin.`);
    process.exitCode = 1;
  } else if (existing) {
    existing.passwordHash = passwordHash;
    existing.role = 'admin';
    existing.isActive = true;
    existing.refreshTokens = [];
    await existing.save();
    console.log(`Updated ${email}: now an active admin with the new password (all sessions signed out).`);
  } else {
    await User.create({ name: nameArg || 'Administrator', email, passwordHash, role: 'admin', isActive: true });
    console.log(`Created admin ${email}`);
  }
} catch (e) {
  console.error('Failed:', e.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
