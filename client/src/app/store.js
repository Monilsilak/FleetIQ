import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { api } from './apiSlice.js';
import authReducer from '../features/auth/authSlice.js';
import bookingDraftReducer from '../features/booking/bookingDraftSlice.js';
import fleetFilterReducer from '../features/fleet/fleetFilterSlice.js';

export const store = configureStore({
  reducer: {
    [api.reducerPath]: api.reducer,
    auth: authReducer,
    bookingDraft: bookingDraftReducer,
    fleetFilter: fleetFilterReducer,
  },
  middleware: (getDefault) => getDefault().concat(api.middleware),
});

setupListeners(store.dispatch);
