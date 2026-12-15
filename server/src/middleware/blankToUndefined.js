/**
 * HTML forms send empty inputs as "". Treat them as "not provided" so optional numeric/date
 * fields validate correctly (otherwise "" would coerce to 0 / Invalid Date).
 */
export const blankToUndefined = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    for (const [k, v] of Object.entries(req.body)) {
      if (typeof v === 'string' && v.trim() === '') delete req.body[k];
    }
  }
  next();
};
