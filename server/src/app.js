import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import path from 'path';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { webhook } from './controllers/paymentController.js';
import authRoutes from './routes/auth.js';
import vehicleRoutes from './routes/vehicles.js';
import bookingRoutes from './routes/bookings.js';
import paymentRoutes from './routes/payments.js';
import inspectionRoutes from './routes/inspections.js';
import kycRoutes from './routes/kyc.js';
import fleetRoutes from './routes/fleet.js';
import externalRoutes from './routes/external.js';
import adminRoutes from './routes/admin.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: env.clientUrl, credentials: true }));
if (env.nodeEnv !== 'test') app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
app.use(cookieParser());

// Razorpay webhook MUST receive the raw body for HMAC verification => registered before express.json().
app.post('/api/payments/razorpay/webhook', express.raw({ type: '*/*', limit: '1mb' }), webhook);

app.use(express.json({ limit: '1mb' }));
// KYC documents are private: only the authenticated /api/kyc/:userId/documents/:docId/file route serves them.
app.use('/uploads/kyc', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } }));
app.use('/uploads', express.static(path.resolve(env.uploadDir), { maxAge: '7d', index: false }));

app.get('/api/health', (_req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({ status: dbUp ? 'ok' : 'degraded', db: dbUp ? 'connected' : 'disconnected', uptimeSec: Math.round(process.uptime()), time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/inspections', inspectionRoutes);
app.use('/api/kyc', kycRoutes);
app.use('/api/fleet', fleetRoutes);
app.use('/api/external', externalRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
