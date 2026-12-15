import { API_URL, refreshOnce } from '../features/auth/refresh.js';
import { setCredentials } from '../features/auth/authSlice.js';

/**
 * Opens a file that needs authentication (KYC documents) in a new tab.
 * A plain <a href> cannot send the in-memory access token, so fetch it with the token and show the blob.
 */
export async function openProtectedFile(store, path) {
  // Open the tab synchronously (inside the click) so popup blockers allow it, then point it at the file.
  const win = window.open('', '_blank');
  if (win) win.document.title = 'Loading document...';
  const get = (token) => fetch(`${API_URL}${path}`, { headers: { authorization: `Bearer ${token}` }, credentials: 'include' });
  try {
    let res = await get(store.getState().auth.accessToken);
    if (res.status === 401) {
      const data = await refreshOnce();
      if (data) {
        store.dispatch(setCredentials(data));
        res = await get(data.accessToken);
      }
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error?.message || `Could not open the document (${res.status})`);
    }
    const url = URL.createObjectURL(await res.blob());
    if (win) win.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  } catch (e) {
    if (win) win.close();
    throw e;
  }
}
