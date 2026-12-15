import { ZodError } from 'zod';
import { env } from '../config/env.js';

export const notFound = (req, res) =>
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.originalUrl} not found` } });

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = err.status || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'Something went wrong';
  let details = err.details;

  if (err instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Invalid request';
    details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  } else if (err.name === 'ValidationError') {
    status = 400;
    code = 'VALIDATION_ERROR';
    details = Object.values(err.errors || {}).map((e) => ({ path: e.path, message: e.message }));
  } else if (err.name === 'CastError') {
    status = 400;
    code = 'BAD_ID';
    message = `Invalid ${err.path}`;
  } else if (err.code === 11000) {
    status = 409;
    code = 'DUPLICATE';
    message = 'Duplicate value: ' + Object.keys(err.keyPattern || {}).join(', ');
  } else if (err.name === 'MulterError') {
    status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    code = 'UPLOAD_ERROR';
    message =
      {
        LIMIT_FILE_SIZE: 'A photo is too large (max 10 MB per file).',
        LIMIT_UNEXPECTED_FILE: `Unexpected file field "${err.field}".`,
        LIMIT_FILE_COUNT: 'Too many files in one upload.',
      }[err.code] || message;
  }

  if (status >= 500) console.error('[error]', err);
  res.status(status).json({ error: { code, message: status >= 500 && env.nodeEnv === 'production' ? 'Internal server error' : message, details } });
}
