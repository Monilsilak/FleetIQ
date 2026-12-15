export const fmtINR = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n ?? 0);

export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-';

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

/** Date -> value for <input type="datetime-local"> (local time). */
export const toLocalInput = (date) => {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export const toIso = (localStr) => (localStr ? new Date(localStr).toISOString() : undefined);

export const errMsg = (e) => {
  if (e?.status === 413) return 'The upload is too large for the server. Use smaller or fewer photos and try again.';
  if (e?.status === 'FETCH_ERROR') return 'Could not reach the server. Check your connection and try again.';
  return e?.data?.error?.message || (e?.status === 'PARSING_ERROR' ? `Server error (${e.originalStatus || 'unknown'}).` : null) || e?.error || e?.message || 'Something went wrong';
};

export const titleCase = (s = '') => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
