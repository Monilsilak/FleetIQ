import 'dotenv/config';

const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 5000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:8080',
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/fleet_rental?replicaSet=rs0',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_access_secret_change_me_32_chars_min',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_me_32_chars_min',
    accessExpires: process.env.JWT_ACCESS_EXPIRES || '15m',
    refreshExpiresDays: num(process.env.JWT_REFRESH_EXPIRES_DAYS, 7),
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
  maps: { googleKey: process.env.GOOGLE_MAPS_API_KEY || '' },
  chargers: { openChargeMapKey: process.env.OPENCHARGEMAP_API_KEY || '' },
  fx: { apiKey: process.env.EXCHANGE_RATE_API_KEY || '' },
  business: {
    bufferMinutes: num(process.env.DEFAULT_BUFFER_MINUTES, 60),
    gstPercent: num(process.env.GST_PERCENT, 18),
    currency: process.env.CURRENCY || 'INR',
    pendingHoldMinutes: 15,
  },
  uploadDir: process.env.UPLOAD_DIR || './uploads',
  // Cloudinary stores uploaded images/documents off-server (Render's disk is wiped on every deploy).
  // Either CLOUDINARY_URL=cloudinary://KEY:SECRET@CLOUD_NAME or the three separate variables.
  cloudinary: {
    url: process.env.CLOUDINARY_URL || '',
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  bootstrapAdmin: {
    email: (process.env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase(),
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD || '',
    name: process.env.BOOTSTRAP_ADMIN_NAME || 'Administrator',
  },
};

export const isHostedDeployment = () => env.nodeEnv === 'production' && /^https:\/\//i.test(env.clientUrl);

/**
 * Checks configuration at startup. On a real deployment (production + https CLIENT_URL) unsafe
 * settings stop the server from starting; on a local Docker run (http://localhost) they only warn,
 * so the demo setup from .env.example keeps working.
 */
export function validateEnv(log = console) {
  const problems = [];
  const warnings = [];
  const weak = (v) => !v || v.length < 32 || /change_me|dev_.*_secret|example|secret_here/i.test(v);

  if (weak(env.jwt.accessSecret)) problems.push('JWT_ACCESS_SECRET is missing, too short (<32 chars) or still a placeholder');
  if (weak(env.jwt.refreshSecret)) problems.push('JWT_REFRESH_SECRET is missing, too short (<32 chars) or still a placeholder');
  if (env.jwt.accessSecret && env.jwt.accessSecret === env.jwt.refreshSecret) problems.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
  if (!process.env.MONGO_URI) problems.push('MONGO_URI is not set');
  if (env.razorpay.keyId && env.razorpay.keySecret && !env.razorpay.webhookSecret) {
    warnings.push('RAZORPAY_WEBHOOK_SECRET is empty: the Razorpay webhook will reject every request');
  }
  if (!cloudinaryConfigured()) warnings.push('Cloudinary is not configured: uploads are stored on local disk and are lost on Render redeploys');
  if (env.bootstrapAdmin.email && env.bootstrapAdmin.password.length < 8) problems.push('BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters');

  if (isHostedDeployment()) {
    if (problems.length) {
      log.error('[config] Refusing to start. Fix these environment variables:\n - ' + problems.join('\n - '));
      throw new Error('Invalid production configuration');
    }
  } else {
    problems.forEach((p) => warnings.push(p + ' (allowed only because CLIENT_URL is not https)'));
  }
  warnings.forEach((w) => log.warn('[config] ' + w));
}

export function cloudinaryConfigured() {
  const c = env.cloudinary;
  return Boolean(c.url || (c.cloudName && c.apiKey && c.apiSecret));
}

// Razorpay runs in simulated mode when key id/secret are not both set.
export const razorpaySimulated = !(env.razorpay.keyId && env.razorpay.keySecret);
