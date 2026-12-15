import User from '../models/User.js';
import { verifyAccessToken } from '../services/tokenService.js';
import { AppError, asyncHandler } from '../utils/AppError.js';

export const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    // The client's RTK Query wrapper treats 401 as "refresh and retry".
    throw new AppError('Access token invalid or expired', 401, 'TOKEN_EXPIRED');
  }
  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) throw new AppError('User not found or disabled', 401, 'UNAUTHENTICATED');
  req.user = user;
  next();
});

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(new AppError('Insufficient permissions', 403, 'FORBIDDEN'));
  next();
};

export const staffOnly = requireRole('admin', 'inspector');
export const adminOnly = requireRole('admin');
