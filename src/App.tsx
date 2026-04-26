/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AppProvider, useAppContext } from './context/AppContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { MasterDashboard } from './pages/MasterDashboard';
import { Companies } from './pages/Companies';
import { POS } from './pages/POS';
import { Inventory } from './pages/Inventory';
import { Sales } from './pages/Sales';
import { Login } from './pages/Login';
import { Users } from './pages/Users';
import { ChangePassword } from './pages/ChangePassword';
import { Settings } from './pages/Settings';
import { PurchaseOrders } from './pages/PurchaseOrders';
import { Suppliers } from './pages/Suppliers';
import { Customers } from './pages/Customers';
import { Reports } from './pages/Reports';
import { CashManagement } from './pages/CashManagement';
import { Devices } from './pages/Devices';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

const Notification = () => {
  const { notification } = useAppContext();
  
  if (!notification) return null;

  return (
    <div className={`fixed top-6 right-6 px-6 py-4 rounded-xl shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-top-4 z-[100] ${
      notification.type === 'success' ? 'bg-green-600 text-white' : 'bg-error text-on-error'
    }`}>
      {notification.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
      <p className="font-medium">{notification.message}</p>
    </div>
  );
};

const ProtectedRoute = () => {
  const { user, loading } = useAuth();
  const location = useLocation();
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-container-lowest">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }
  
  if (!user) return <Navigate to="/login" replace />;
  
  if (user.requiresPasswordChange && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  return <Outlet />;
};

const RoleBasedHome = () => {
  const { user } = useAuth();
  if (user?.role === 'master') return <MasterDashboard />;
  if (user?.role === 'cashier') return <Navigate to="/pos" replace />;
  return <Dashboard />;
};

export default function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <Notification />
        <Router>
          <Routes>
            <Route path="/login" element={<Login />} />
            
            <Route element={<ProtectedRoute />}>
              <Route path="/change-password" element={<ChangePassword />} />
              <Route path="/" element={<Layout />}>
                <Route index element={<RoleBasedHome />} />
                <Route path="companies" element={<Companies />} />
                <Route path="pos" element={<POS />} />
                <Route path="inventory" element={<Inventory />} />
                <Route path="sales" element={<Sales />} />
                <Route path="purchase-orders" element={<PurchaseOrders />} />
                <Route path="suppliers" element={<Suppliers />} />
                <Route path="customers" element={<Customers />} />
                <Route path="reports" element={<Reports />} />
                <Route path="cash-management" element={<CashManagement />} />
                <Route path="users" element={<Users />} />
                <Route path="settings" element={<Settings />} />
                <Route path="devices" element={<Devices />} />
              </Route>
            </Route>
          </Routes>
        </Router>
      </AppProvider>
    </AuthProvider>
  );
}
