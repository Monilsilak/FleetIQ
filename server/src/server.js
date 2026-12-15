import app from './app.js';
import { connectDb } from './config/db.js';
import { env, razorpaySimulated, validateEnv, cloudinaryConfigured } from './config/env.js';
import { bootstrapAdmin } from './services/bootstrapAdmin.js';
import { expirePendingHolds } from './services/bookingService.js';
import { runWatchdog } from './services/fleetHealthService.js';
import { computeLateRisk } from './services/lateRiskService.js';

async function main() {
  validateEnv();
  await connectDb();
  await bootstrapAdmin().catch((e) => console.error('[bootstrap]', e.message));
  console.log(`[storage] ${cloudinaryConfigured() ? 'Cloudinary' : 'local disk (' + env.uploadDir + ')'}`);
  const server = app.listen(env.port, () => {
    console.log(`[server] listening on :${env.port} (${env.nodeEnv})`);
    console.log(`[payments] Razorpay mode: ${razorpaySimulated ? 'SIMULATED (set RAZORPAY_KEY_ID/SECRET for live test mode)' : 'LIVE/TEST KEYS'}`);
  });

  const safe = (name, fn) => () => fn().catch((e) => console.error(`[job:${name}]`, e.message));
  const jobs = [
    setInterval(safe('expire-holds', expirePendingHolds), 60 * 1000),
    setInterval(safe('watchdog', runWatchdog), 10 * 60 * 1000),
    setInterval(safe('late-risk', computeLateRisk), 5 * 60 * 1000),
  ];
  jobs.forEach((j) => j.unref());

  const shutdown = () => { console.log('[server] shutting down'); server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 10000).unref(); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => { console.error('[fatal]', e); process.exit(1); });
