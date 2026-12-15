import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import * as c from '../controllers/authController.js';

const r = Router();
const limiter = rateLimit({ windowMs: 60000, max: 30 });

r.post('/register', limiter, validate({ body: c.registerSchema }), c.register);
r.post('/login', limiter, validate({ body: c.loginSchema }), c.login);
r.post('/refresh', c.refresh);
r.post('/logout', c.logout);
r.get('/me', authenticate, c.me);

export default r;
