import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { refreshOnce } from './refresh.js';

/** Restore the session on page load from the HttpOnly refresh cookie. */
export const bootstrapAuth = createAsyncThunk('auth/bootstrap', async () => {
  const data = await refreshOnce();
  return data; // { accessToken, user } | null
});

const authSlice = createSlice({
  name: 'auth',
  // The access token lives in memory only (never localStorage) to limit XSS exposure.
  initialState: { accessToken: null, user: null, ready: false },
  reducers: {
    setCredentials(state, { payload }) {
      state.accessToken = payload.accessToken;
      state.user = payload.user;
      state.ready = true;
    },
    loggedOut(state) {
      state.accessToken = null;
      state.user = null;
      state.ready = true;
    },
  },
  extraReducers: (b) => {
    b.addCase(bootstrapAuth.fulfilled, (state, { payload }) => {
      if (payload) {
        state.accessToken = payload.accessToken;
        state.user = payload.user;
      }
      state.ready = true;
    });
    b.addCase(bootstrapAuth.rejected, (state) => {
      state.ready = true;
    });
  },
});

export const { setCredentials, loggedOut } = authSlice.actions;
export const selectUser = (s) => s.auth.user;
export const selectIsStaff = (s) => ['admin', 'inspector'].includes(s.auth.user?.role);
export default authSlice.reducer;
