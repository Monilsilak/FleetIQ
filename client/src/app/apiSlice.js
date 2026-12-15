import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { API_URL, refreshOnce } from '../features/auth/refresh.js';
import { setCredentials, loggedOut } from '../features/auth/authSlice.js';

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_URL,
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    const token = getState().auth.accessToken;
    if (token) headers.set('authorization', `Bearer ${token}`);
    return headers;
  },
});

const AUTH_URLS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

/** On 401: refresh once (single-flight), store the new access token, then retry the original request. */
const baseQueryWithReauth = async (args, api, extra) => {
  let result = await rawBaseQuery(args, api, extra);
  const url = typeof args === 'string' ? args : args.url;
  if (result.error?.status === 401 && !AUTH_URLS.includes(url)) {
    const data = await refreshOnce();
    if (data) {
      api.dispatch(setCredentials(data));
      result = await rawBaseQuery(args, api, extra);
    } else {
      api.dispatch(loggedOut());
    }
  }
  return result;
};

const q = (url, params) => ({ url, params });
const post = (url, body) => ({ url, method: 'POST', body });

export const api = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: ['Vehicle', 'Booking', 'Inspection', 'Maintenance', 'Payment', 'Analytics', 'Kyc', 'Branch', 'User'],
  endpoints: (b) => ({
    // ---- auth ----
    login: b.mutation({ query: (body) => post('/auth/login', body) }),
    register: b.mutation({ query: (body) => post('/auth/register', body) }),
    logout: b.mutation({ query: () => post('/auth/logout') }),

    // ---- vehicles / pricing / external ----
    getVehicles: b.query({ query: (p) => q('/vehicles', p), providesTags: ['Vehicle'] }),
    getVehicle: b.query({ query: (id) => `/vehicles/${id}`, providesTags: (_r, _e, id) => [{ type: 'Vehicle', id }] }),
    getBranches: b.query({ query: () => '/vehicles/branches', providesTags: ['Branch'] }),

    // ---- admin: branches & users ----
    getAdminBranches: b.query({ query: () => '/admin/branches', providesTags: ['Branch'] }),
    createBranch: b.mutation({ query: (body) => post('/admin/branches', body), invalidatesTags: ['Branch'] }),
    updateBranch: b.mutation({ query: ({ id, ...body }) => ({ url: `/admin/branches/${id}`, method: 'PATCH', body }), invalidatesTags: ['Branch', 'Vehicle'] }),
    deleteBranch: b.mutation({ query: (id) => ({ url: `/admin/branches/${id}`, method: 'DELETE' }), invalidatesTags: ['Branch'] }),
    getAdminUsers: b.query({ query: (p) => q('/admin/users', p), providesTags: ['User'] }),
    createUser: b.mutation({ query: (body) => post('/admin/users', body), invalidatesTags: ['User', 'Branch'] }),
    updateUser: b.mutation({ query: ({ id, ...body }) => ({ url: `/admin/users/${id}`, method: 'PATCH', body }), invalidatesTags: ['User', 'Branch'] }),
    resetUserPassword: b.mutation({ query: ({ id, password }) => post(`/admin/users/${id}/reset-password`, { password }) }),
    getAdminVehicles: b.query({ query: () => '/vehicles/admin/list', providesTags: ['Vehicle'] }),
    createVehicle: b.mutation({ query: (formData) => ({ url: '/vehicles', method: 'POST', body: formData }), invalidatesTags: ['Vehicle', 'Analytics'] }),
    updateVehicle: b.mutation({ query: ({ id, body }) => ({ url: `/vehicles/${id}`, method: 'PATCH', body }), invalidatesTags: ['Vehicle', 'Analytics'] }),
    getAvailability: b.query({ query: ({ id, ...p }) => q(`/vehicles/${id}/availability`, p), providesTags: ['Booking'] }),
    simulatePrice: b.mutation({ query: (body) => post('/vehicles/simulate', body) }),
    getDistance: b.query({ query: (p) => q('/external/distance', p) }),
    getChargers: b.query({ query: (p) => q('/external/chargers', p) }),
    getRangeCheck: b.query({ query: (p) => q('/external/range-check', p) }),
    getFx: b.query({ query: (p) => q('/external/fx', p) }),

    // ---- bookings ----
    getBookings: b.query({ query: (p) => q('/bookings', p), providesTags: ['Booking'] }),
    getBooking: b.query({ query: (id) => `/bookings/${id}`, providesTags: (_r, _e, id) => [{ type: 'Booking', id }] }),
    createBooking: b.mutation({ query: (body) => post('/bookings', body), invalidatesTags: ['Booking', 'Vehicle', 'Analytics'] }),
    cancelBooking: b.mutation({ query: (id) => post(`/bookings/${id}/cancel`), invalidatesTags: ['Booking', 'Vehicle', 'Payment', 'Analytics'] }),
    startBooking: b.mutation({ query: (id) => post(`/bookings/${id}/start`), invalidatesTags: ['Booking', 'Analytics'] }),
    completeBooking: b.mutation({ query: (id) => post(`/bookings/${id}/complete`), invalidatesTags: ['Booking', 'Vehicle', 'Inspection', 'Analytics'] }),
    getLateRisk: b.query({ query: () => '/bookings/risk/late', providesTags: ['Booking', 'Analytics'] }),

    // ---- payments ----
    getPaymentMode: b.query({ query: () => '/payments/mode' }),
    createOrder: b.mutation({ query: (bookingId) => post('/payments/razorpay/order', { bookingId }) }),
    verifyPayment: b.mutation({ query: (body) => post('/payments/razorpay/verify', body), invalidatesTags: ['Booking', 'Payment', 'Analytics'] }),
    getPayments: b.query({ query: (bookingId) => `/payments/booking/${bookingId}`, providesTags: ['Payment'] }),
    settleDeposit: b.mutation({ query: (body) => post('/payments/deposit/settle', body), invalidatesTags: ['Booking', 'Payment', 'Analytics'] }),

    // ---- inspections ----
    getInspections: b.query({ query: (bookingId) => `/inspections/booking/${bookingId}`, providesTags: (_r, _e, id) => [{ type: 'Inspection', id }] }),
    createInspection: b.mutation({ query: (formData) => ({ url: '/inspections', method: 'POST', body: formData }), invalidatesTags: ['Inspection', 'Booking'] }),
    acknowledgeInspection: b.mutation({ query: (id) => post(`/inspections/${id}/acknowledge`), invalidatesTags: ['Inspection'] }),

    // ---- KYC ----
    getMyKyc: b.query({ query: () => '/kyc/me', providesTags: ['Kyc'] }),
    uploadKyc: b.mutation({ query: (formData) => ({ url: '/kyc/upload', method: 'POST', body: formData }), invalidatesTags: ['Kyc', 'Analytics'] }),
    getKycQueue: b.query({ query: () => '/kyc/queue', providesTags: ['Kyc'] }),
    reviewKyc: b.mutation({ query: ({ userId, ...body }) => post(`/kyc/${userId}/review`, body), invalidatesTags: ['Kyc', 'Analytics'] }),

    // ---- fleet ops ----
    getOverview: b.query({ query: () => '/fleet/analytics/overview', providesTags: ['Analytics'] }),
    getAlerts: b.query({ query: () => '/fleet/alerts', providesTags: ['Maintenance', 'Vehicle', 'Analytics'] }),
    getMaintenance: b.query({ query: (p) => q('/fleet/maintenance', p), providesTags: ['Maintenance'] }),
    createMaintenance: b.mutation({ query: (body) => post('/fleet/maintenance', body), invalidatesTags: ['Maintenance', 'Vehicle', 'Analytics'] }),
    completeMaintenance: b.mutation({ query: ({ id, ...body }) => post(`/fleet/maintenance/${id}/complete`, body), invalidatesTags: ['Maintenance', 'Vehicle', 'Analytics'] }),
    challanLookup: b.query({ query: (p) => q('/fleet/challan-lookup', p) }),
  }),
});

export const {
  useLoginMutation, useRegisterMutation, useLogoutMutation,
  useGetAdminVehiclesQuery, useCreateVehicleMutation, useUpdateVehicleMutation,
  useGetAdminBranchesQuery, useCreateBranchMutation, useUpdateBranchMutation, useDeleteBranchMutation,
  useGetAdminUsersQuery, useCreateUserMutation, useUpdateUserMutation, useResetUserPasswordMutation,
  useGetVehiclesQuery, useGetVehicleQuery, useGetBranchesQuery, useGetAvailabilityQuery, useSimulatePriceMutation,
  useLazyGetDistanceQuery, useGetChargersQuery, useGetRangeCheckQuery, useGetFxQuery,
  useGetBookingsQuery, useGetBookingQuery, useCreateBookingMutation, useCancelBookingMutation, useStartBookingMutation,
  useCompleteBookingMutation, useGetLateRiskQuery,
  useGetPaymentModeQuery, useCreateOrderMutation, useVerifyPaymentMutation, useGetPaymentsQuery, useSettleDepositMutation,
  useGetInspectionsQuery, useCreateInspectionMutation, useAcknowledgeInspectionMutation,
  useGetMyKycQuery, useUploadKycMutation, useGetKycQueueQuery, useReviewKycMutation,
  useGetOverviewQuery, useGetAlertsQuery, useGetMaintenanceQuery, useCreateMaintenanceMutation, useCompleteMaintenanceMutation,
  useLazyChallanLookupQuery,
} = api;
