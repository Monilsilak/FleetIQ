export const API_URL = import.meta.env.VITE_API_URL || '/api';

let inflight = null;

async function doRefresh() {
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, { method: 'POST', credentials: 'include' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/**
 * Single-flight refresh. The server rotates refresh tokens and treats reuse as theft,
 * so concurrent callers (bootstrap, many 401s, React StrictMode double effects, other tabs)
 * must never send the same cookie twice: share one promise in this tab and use the
 * Web Locks API to serialise across tabs.
 */
export function refreshOnce() {
  if (!inflight) {
    const run = () => doRefresh();
    inflight = (navigator.locks ? navigator.locks.request('fleet-refresh', run) : run()).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}
