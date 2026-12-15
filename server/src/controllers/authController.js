import bcrypt from 'bcryptjs';
import { z } from 'zod';
import User from '../models/User.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import {
  signAccessToken, issueRefreshToken, rotateRefreshToken, revokeRefreshToken,
  setRefreshCookie, clearRefreshCookie, readRefreshCookie,
} from '../services/tokenService.js';

export const registerSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  phone: z.string().min(7).max(20).optional(),
});
export const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

async function startSession(req, res, user, status = 200) {
  const { token, expiresAt } = await issueRefreshToken(user._id, { userAgent: req.headers['user-agent'] });
  setRefreshCookie(res, token, expiresAt);
  res.status(status).json({ accessToken: signAccessToken(user), user: user.toSafeJSON() });
}

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, phone } = req.body;
  if (await User.exists({ email: email.toLowerCase() })) throw new AppError('Email already registered', 409, 'EMAIL_TAKEN');
  const user = await User.create({ name, email, phone, passwordHash: await bcrypt.hash(password, 10), role: 'customer' });
  await startSession(req, res, user, 201);
});

export const login = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() }).select('+passwordHash');
  const ok = user && user.isActive && (await bcrypt.compare(req.body.password, user.passwordHash));
  if (!ok) throw new AppError('Invalid email or password', 401, 'BAD_CREDENTIALS');
  await startSession(req, res, user);
});

export const refresh = asyncHandler(async (req, res) => {
  const token = readRefreshCookie(req);
  if (!token) throw new AppError('No refresh token', 401, 'NO_REFRESH');
  try {
    const { user, token: next, expiresAt } = await rotateRefreshToken(token, req.headers['user-agent']);
    setRefreshCookie(res, next, expiresAt);
    res.json({ accessToken: signAccessToken(user), user: user.toSafeJSON() });
  } catch (e) {
    clearRefreshCookie(res);
    throw e;
  }
});

export const logout = asyncHandler(async (req, res) => {
  const token = readRefreshCookie(req);
  if (token) await revokeRefreshToken(token);
  clearRefreshCookie(res);
  res.json({ ok: true });
});

export const me = asyncHandler(async (req, res) => res.json({ user: req.user.toSafeJSON() }));
