import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDb() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 15000 });
  // Make sure compound indexes exist before serving traffic.
  await mongoose.connection.syncIndexes();
  console.log('[db] connected');
}
