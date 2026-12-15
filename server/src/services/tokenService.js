import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const COOKIE_NAME = 'refresh_token';

export const signAccessToken = (user) =>
  jwt.sign({ sub: String(user._id), role: user.role }, env.jwt.accessSecret, { expiresIn: env.jwt.accessExpires });

export const verifyAccessToken = (token) => jwt.verify(token, env.jwt.accessSecret);

export async function issueRefreshToken(userId, { family, userAgent } = {}) {
  const jti = crypto.randomUUID();
  family = family || crypto.randomUUID();
  const days = env.jwt.refreshExpiresDays;
  const expiresAt = new Date(Date.now() + days * 86400000);
  const token = jwt.sign({ sub: String(userId), jti, family }, env.jwt.refreshSecret, { expiresIn: `${days}d` });

  await User.updateOne({ _id: userId }, { $pull: { refreshTokens: { expiresAt: { $lt: new Date() } } } });
  await User.updateOne(
    { _id: userId },
    { $push: { refreshTokens: { $each: [{ jti, tokenHash: sha(token), family, expiresAt, userAgent }], $slice: -20 } } }
  );
  return { token, expiresAt };
}

async function revokeFamily(userId, family) {
  await User.updateOne(
    { _id: userId },
    { $set: { 'refreshTokens.$[t].revokedAt': new Date() } },
    { arrayFilters: [{ 't.family': family, 't.revokedAt': { $exists: false } }] }
  );
}

/** Rotation with reuse detection: a used/unknown refresh token revokes its whole family. */
export async function rotateRefreshToken(token, userAgent) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwt.refreshSecret);
  } catch {
    throw new AppError('Invalid refresh token', 401, 'INVALID_REFRESH');
  }

  const res = await User.updateOne(
    { _id: payload.sub, refreshTokens: { $elemMatch: { jti: payload.jti, tokenHash: sha(token), revokedAt: { $exists: false } } } },
    { $set: { 'refreshTokens.$.revokedAt': new Date() } }
  );
  if (res.modifiedCount === 0) {
    await revokeFamily(payload.sub, payload.family); // possible token theft
    throw new AppError('Refresh token reuse detected; please sign in again', 401, 'REFRESH_REUSED');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) throw new AppError('User disabled', 401, 'INVALID_REFRESH');
  const next = await issueRefreshToken(user._id, { family: payload.family, userAgent });
  return { user, ...next };
}

export async function revokeRefreshToken(token) {
  try {
    const p = jwt.verify(token, env.jwt.refreshSecret);
    await User.updateOne(
      { _id: p.sub, 'refreshTokens.jti': p.jti },
      { $set: { 'refreshTokens.$.revokedAt': new Date() } }
    );
  } catch {
    /* already invalid -> nothing to revoke */
  }
}

const cookieOpts = (expires) => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: env.nodeEnv === 'production' && env.clientUrl.startsWith('https'),
  path: '/api/auth',
  ...(expires ? { expires } : {}),
});

export const setRefreshCookie = (res, token, expiresAt) => res.cookie(COOKIE_NAME, token, cookieOpts(expiresAt));
export const clearRefreshCookie = (res) => res.clearCookie(COOKIE_NAME, cookieOpts());
export const readRefreshCookie = (req) => req.cookies?.[COOKIE_NAME];
