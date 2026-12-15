import { Router } from 'express';
import { authenticate, adminOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as c from '../controllers/paymentController.js';

// NOTE: the webhook route is registered in app.js with express.raw() before express.json().
const r = Router();

r.get('/mode', c.mode);
r.post('/razorpay/order', authenticate, validate({ body: c.orderSchema }), c.createOrder);
r.post('/razorpay/verify', authenticate, validate({ body: c.verifySchema }), c.verifyPayment);
r.post('/deposit/settle', authenticate, adminOnly, validate({ body: c.settleSchema }), c.settleDeposit);
r.post('/refund', authenticate, adminOnly, validate({ body: c.refundSchema }), c.manualRefund);
r.get('/booking/:bookingId', authenticate, c.listForBooking);

export default r;
