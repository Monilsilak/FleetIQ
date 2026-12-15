import { createSlice } from '@reduxjs/toolkit';
import { toLocalInput } from '../../utils/format.js';

const defaultStart = () => {
  const d = new Date(Date.now() + 3 * 3600000);
  d.setMinutes(0, 0, 0);
  return toLocalInput(d);
};
const defaultEnd = () => {
  const d = new Date(Date.now() + 27 * 3600000);
  d.setMinutes(0, 0, 0);
  return toLocalInput(d);
};

const initialState = {
  vehicleId: null,
  startAt: defaultStart(),
  endAt: defaultEnd(),
  insuranceTier: 'Standard',
  estimatedKm: 150,
  origin: '',
  destination: '',
};

const bookingDraftSlice = createSlice({
  name: 'bookingDraft',
  initialState,
  reducers: {
    setDraft: (state, { payload }) => ({ ...state, ...payload }),
    resetDraft: () => ({ ...initialState, startAt: defaultStart(), endAt: defaultEnd() }),
  },
});

export const { setDraft, resetDraft } = bookingDraftSlice.actions;
export default bookingDraftSlice.reducer;
