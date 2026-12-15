import { createSlice } from '@reduxjs/toolkit';

const initialState = { branch: '', fuelType: '', category: '', q: '', startAt: '', endAt: '' };

const fleetFilterSlice = createSlice({
  name: 'fleetFilter',
  initialState,
  reducers: {
    setFilter: (state, { payload }) => ({ ...state, ...payload }),
    clearFilters: () => initialState,
  },
});

export const { setFilter, clearFilters } = fleetFilterSlice.actions;
export default fleetFilterSlice.reducer;
