import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { env } from '../config/env.js';

/**
 * Creates the first administrator from BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD, but ONLY when the
 * database has no admin yet. Needed on hosts without a shell (Render free tier). It never overwrites or
 * resets an existing account, so it is safe to leave configured; remove the variables after first login.
 */
export async function bootstrapAdmin(log = console) {
  const { email, password, name } = env.bootstrapAdmin;
  if (!email || !password) return { created: false, reason: 'not-configured' };
  if (password.length < 8) {
    log.warn('[bootstrap] BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters; skipped');
    return { created: false, reason: 'weak-password' };
  }
  if (await User.exists({ role: 'admin' })) return { created: false, reason: 'admin-exists' };
  if (await User.exists({ email })) {
    log.warn(`[bootstrap] ${email} already exists as a non-admin account; skipped (promote it from a DB tool or use another email)`);
    return { created: false, reason: 'email-taken' };
  }
  await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10), role: 'admin', isActive: true });
  log.log(`[bootstrap] First admin created: ${email}. Remove BOOTSTRAP_ADMIN_* from the environment now.`);
  return { created: true };
}
