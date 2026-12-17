import { HashRouter as Router, Routes, Route, Navigate, Outlet } from "react-router-dom";
import ProductList from "./pages/ProductList";
import ProductDetail from "./pages/ProductDetails";
import NavBar from "./components/NavBar";
import Footer from "./components/Footer";
import CartPage from "./pages/CartPage";
import CheakoutPage from "./pages/CheakoutPage";
import Login from "./pages/Login";
import SignupPage from "./pages/SignupPage";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import VerifyEmail from "./pages/VerifyEmail";
import PrivateRouter from "./components/PrivateRouter";
import AdminRouter from "./components/AdminRouter";
import AdminPanel from "./pages/AdminPanel";
import AdminLogin from "./pages/AdminLogin";
import ScrollToTop from "./components/ScrollToTop";
import './static/App.css';
import Profile from "./pages/Profile";
import OrderTracking from "./pages/OrderTracking";
import SellerHub from "./pages/SellerHub";
import About from "./pages/About";
import ShippingInfo from "./pages/ShippingInfo";
import SavedItems from "./pages/SavedItems";
import NotFound from "./pages/NotFound";
import { CartProvider } from "./context/CardContext.jsx";
import { ToastProvider } from "./context/ToastContext.jsx";
import { NotificationProvider } from "./context/NotificationContext.jsx";
import { useEffect } from "react";
import { getAccessToken, clearToken, isAdminSession, isSellerOnlyUser, saveAdminPermissions } from "./utils/auth";
import { apiUrl } from "./utils/api";

const CustomerRoute = () => {
  if (isAdminSession()) return <Navigate to="/admin" replace />;
  return isSellerOnlyUser() ? <Navigate to="/seller" replace /> : <Outlet />;
};

const NonAdminRoute = () => {
  return isAdminSession() ? <Navigate to="/admin" replace /> : <Outlet />;
};

const App = () => {
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    const verifyToken = async () => {
      const token = getAccessToken();
      if (token) {
        try {
          const res = await fetch(apiUrl('/api/profile/'), {
            headers: {
              Authorization: `Bearer ${token}`
            }
          });
          if (res.status === 401 || res.status === 403) {
            clearToken();
            window.location.reload();
          } else if (res.ok) {
            const profile = await res.json();
            if (profile.is_staff !== undefined) {
              localStorage.setItem('is_staff', profile.is_staff ? 'true' : 'false');
            }
            if (profile.is_seller !== undefined) {
              localStorage.setItem('is_seller', profile.is_seller ? 'true' : 'false');
            }
            if (profile.permissions !== undefined) {
              saveAdminPermissions(profile.permissions);
            }
          }
        } catch {
          // Network errors or backend unreachable, ignore
        }
      }
    };
    verifyToken();
  }, []);

  return (
    <Router>
      <ToastProvider>
        <ScrollToTop />
        <NotificationProvider>
          <CartProvider>
            <div className="app-shell">
              <a href="#main-content" className="skip-link">Skip to main content</a>
              <NavBar />
              <main id="main-content" className="app-main">
                <Routes>
                  <Route element={<CustomerRoute />}>
                    <Route path="/" element={<ProductList />} />
                    <Route path="/products/:id" element={<ProductDetail />} />
                    <Route path="/about" element={<About />} />
                    <Route path="/shipping-info" element={<ShippingInfo />} />
                    <Route path="/saved-items" element={<SavedItems />} />

                    <Route element={<PrivateRouter />}>
                      <Route path="/cart" element={<CartPage />} />
                      <Route path="/checkout" element={<CheakoutPage />} />
                      <Route path="/orders" element={<OrderTracking />} />
                      <Route path="/orders/:id" element={<OrderTracking />} />
                    </Route>
                  </Route>

                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<SignupPage />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password/:uid/:token" element={<ResetPassword />} />
                  <Route path="/verify-email/:uid/:token" element={<VerifyEmail />} />

                  <Route element={<PrivateRouter />}>
                    <Route element={<NonAdminRoute />}>
                      <Route path="/profile" element={<Profile />} />
                      <Route path="/seller" element={<SellerHub />} />
                    </Route>
                  </Route>

                  <Route element={<AdminRouter />}>
                    <Route path="/admin" element={<AdminPanel />} />
                    <Route path="/admin/add-product" element={<AdminPanel defaultSection="products" />} />
                    <Route path="/admin/orders" element={<AdminPanel defaultSection="orders" />} />
                  </Route>
                  <Route path="/admin/login" element={<AdminLogin />} />

                  <Route path="*" element={<NotFound />} />
                </Routes>
              </main>
              <Footer />
            </div>
          </CartProvider>
        </NotificationProvider>
      </ToastProvider>
    </Router>
  );
};

export default App;
