import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';

import CustomerLayout from './components/CustomerLayout';
import ProtectedRoute from './components/ProtectedRoute';
import NotFound from './components/NotFound';

/* Customer pages */
import Home from './pages/Home';
import Shop from './pages/Shop';
import ProductDetails from './pages/ProductDetails';
import Cart from './pages/Cart';
import AddAddress from './pages/AddAddress';
import Checkout from './pages/Checkout';
import Payment from './pages/Payment';
import Orders from './pages/Orders';
import OrderDetails from './pages/OrderDetails';
import OrderTracking from './pages/OrderTracking';
import Invoice from './pages/Invoice';
import Profile from './pages/Profile';
import Account from './pages/Account';
import LegalPage from './pages/LegalPage';

/* Auth pages */
import CustomerAuth from './pages/CustomerAuth';
import VerifyOtp from './pages/VerifyOtp';
import StaffLogin from './pages/StaffLogin';
import ResetPassword from './pages/ResetPassword';

/* Admin */
import AdminLayout from './admin/AdminLayout';
import AdminDashboard from './admin/AdminDashboard';
import AdminOrders from './admin/AdminOrders';
import AdminDelivery from './admin/AdminDelivery';
import AdminDeliveryBoys from './admin/AdminDeliveryBoys';
import AdminProducts from './admin/AdminProducts';
import AdminCategories from './admin/AdminCategories';
import AdminInventory from './admin/AdminInventory';
import AdminCustomers from './admin/AdminCustomers';
import AdminReviews from './admin/AdminReviews';
import AdminOffers from './admin/AdminOffers';
import AdminContactMessages from './admin/AdminContactMessages';
import AdminSiteSettings from './admin/AdminSiteSettings';
import AdminContactSettings from './admin/AdminContactSettings';
import AdminAccountSettings from './admin/AdminAccountSettings';

/* Delivery */
import DeliveryDashboard from './delivery/DeliveryDashboard';

function LoginRouteGate() {
  const [searchParams] = useSearchParams();
  const role = searchParams.get('role');
  if (role === 'admin' || role === 'delivery') {
    return <StaffLogin />;
  }
  const redirect = searchParams.get('redirect');
  return <Navigate replace to={redirect ? '/auth?redirect=' + encodeURIComponent(redirect) : '/auth'} />;
}

export default function App() {
  return (
    <Routes>
      {/* Standalone auth pages (no site chrome) */}
      <Route path="/auth" element={<CustomerAuth />} />
      <Route path="/verify-otp" element={<VerifyOtp />} />
      <Route path="/login" element={<LoginRouteGate />} />
      <Route path="/admin/login" element={<StaffLogin forcedRole="admin" />} />
      <Route path="/delivery/login" element={<StaffLogin forcedRole="delivery" />} />
      <Route path="/register" element={<Navigate replace to="/auth" />} />
      <Route path="/forgot-password" element={<Navigate replace to="/auth" />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Standalone printable bill */}
      <Route path="/invoice" element={<Invoice />} />

      {/* Delivery partner */}
      <Route
        path="/delivery/dashboard"
        element={<ProtectedRoute role="delivery"><DeliveryDashboard /></ProtectedRoute>}
      />

      {/* Admin panel */}
      <Route
        path="/admin"
        element={<ProtectedRoute role="admin"><AdminLayout /></ProtectedRoute>}
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="delivery" element={<AdminDelivery />} />
        <Route path="delivery-boys" element={<AdminDeliveryBoys />} />
        <Route path="products" element={<AdminProducts />} />
        <Route path="categories" element={<AdminCategories />} />
        <Route path="inventory" element={<AdminInventory />} />
        <Route path="customers" element={<AdminCustomers />} />
        <Route path="reviews" element={<AdminReviews />} />
        <Route path="offers" element={<AdminOffers />} />
        <Route path="contact-messages" element={<AdminContactMessages />} />
        <Route path="account-settings" element={<AdminAccountSettings />} />
        <Route path="site-settings" element={<AdminSiteSettings />} />
        <Route path="contact-settings" element={<AdminContactSettings />} />
      </Route>

      {/* Customer site */}
      <Route element={<CustomerLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/shop" element={<ProtectedRoute><Shop /></ProtectedRoute>} />
        <Route path="/product-details" element={<ProtectedRoute><ProductDetails /></ProtectedRoute>} />
        <Route path="/cart" element={<ProtectedRoute><Cart /></ProtectedRoute>} />
        <Route path="/add-address" element={<ProtectedRoute><AddAddress /></ProtectedRoute>} />
        <Route path="/checkout" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
        <Route path="/payment" element={<ProtectedRoute><Payment /></ProtectedRoute>} />
        <Route path="/orders" element={<ProtectedRoute><Orders /></ProtectedRoute>} />
        <Route path="/order-details" element={<ProtectedRoute><OrderDetails /></ProtectedRoute>} />
        <Route path="/order-tracking" element={<ProtectedRoute><OrderTracking /></ProtectedRoute>} />
        <Route path="/account" element={<ProtectedRoute><Account /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        <Route path="/terms" element={<LegalPage type="terms" />} />
        <Route path="/privacy" element={<LegalPage type="privacy" />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
