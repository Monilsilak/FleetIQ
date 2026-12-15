import { useEffect } from 'react';
import { Route, Routes, Navigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { bootstrapAuth } from './features/auth/authSlice.js';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Vehicles from './pages/Vehicles.jsx';
import VehicleDetail from './pages/VehicleDetail.jsx';
import MyBookings from './pages/MyBookings.jsx';
import Kyc from './pages/Kyc.jsx';
import Dashboard from './pages/ops/Dashboard.jsx';
import OpsBookings from './pages/ops/OpsBookings.jsx';
import KycQueue from './pages/ops/KycQueue.jsx';
import FleetTools from './pages/ops/FleetTools.jsx';
import VehicleManager from './pages/ops/VehicleManager.jsx';
import BranchManager from './pages/ops/BranchManager.jsx';
import UserManager from './pages/ops/UserManager.jsx';

const STAFF = ['admin', 'inspector'];

export default function App() {
  const dispatch = useDispatch();
  useEffect(() => { dispatch(bootstrapAuth()); }, [dispatch]);

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Vehicles />} />
        <Route path="vehicles/:id" element={<VehicleDetail />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="my-bookings" element={<ProtectedRoute><MyBookings /></ProtectedRoute>} />
        <Route path="kyc" element={<ProtectedRoute roles={['customer']}><Kyc /></ProtectedRoute>} />
        <Route path="ops" element={<ProtectedRoute roles={STAFF}><Dashboard /></ProtectedRoute>} />
        <Route path="ops/bookings" element={<ProtectedRoute roles={STAFF}><OpsBookings /></ProtectedRoute>} />
        <Route path="ops/vehicles" element={<ProtectedRoute roles={['admin']}><VehicleManager /></ProtectedRoute>} />
        <Route path="ops/branches" element={<ProtectedRoute roles={['admin']}><BranchManager /></ProtectedRoute>} />
        <Route path="ops/users" element={<ProtectedRoute roles={['admin']}><UserManager /></ProtectedRoute>} />
        <Route path="ops/kyc" element={<ProtectedRoute roles={STAFF}><KycQueue /></ProtectedRoute>} />
        <Route path="ops/tools" element={<ProtectedRoute roles={STAFF}><FleetTools /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
