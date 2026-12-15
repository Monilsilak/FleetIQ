import { Router } from 'express';
import { authenticate, requireRole, staffOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as c from '../controllers/bookingController.js';

const r = Router();
r.use(authenticate);

r.get('/risk/late', staffOnly, c.lateRisk);
r.get('/', validate({ query: c.listSchema }), c.list);
r.post('/', requireRole('customer', 'admin'), validate({ body: c.createSchema }), c.create);
r.get('/:id', c.getOne);
r.post('/:id/cancel', c.cancel);
r.post('/:id/start', staffOnly, c.start);
r.post('/:id/complete', staffOnly, c.complete);

export default r;
