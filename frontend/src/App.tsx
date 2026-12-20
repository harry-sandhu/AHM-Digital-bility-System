import React, { useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider, registerExternalToastHandler, useToast } from "./context/ToastContext";
import type { Role } from "./types/auth";
import LandingPage from "./Pages/LandingPage";
import LoginPage from "./Pages/LoginPage";
import SignupPage from "./Pages/SignupPage";
import HomePage from "./Pages/HomePage";
import BiltyPage from "./Pages/BiltyPage";
import BiltyPaymentPage from "./Pages/BiltyPaymentPage";
import UsersPage from "./Pages/UsersPage";
import CreateAdminPage from "./Pages/CreateAdminPage";
import BiltyTermsPage from "./Pages/BiltyTermsPage";
import SuperadminDashboardPage from "./Pages/SuperadminDashboardPage";
import BiltyEditPage from "./Pages/BiltyEditPage";
import SuggestionsPage from "./Pages/SuggestionsPage";
import RaastaCheckPage from "./Pages/RaastaCheckPage";
import TenantInvitePage from "./Pages/TenantInvitePage";
import TenantsPage from "./Pages/TenantsPage";
import SubscriptionLockedPage from "./Pages/SubscriptionLockedPage";
import LoadingScreen from "./components/LoadingScreen";

const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  allowedRoles?: Role[];
}> = ({ children, allowedRoles }) => {
  const { token, role } = useAuth();

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && (!role || !allowedRoles.includes(role))) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
};

const AppRoutes = () => {
  const { token, isInitializing } = useAuth();

  if (isInitializing) {
    return <LoadingScreen />;
  }

  return (
    <Routes>
      <Route path="/raasta-check" element={<RaastaCheckPage />} />
      <Route path="/tenant-invite/:token" element={<TenantInvitePage />} />
      <Route
        path="/subscription-locked"
        element={
          <ProtectedRoute>
            <SubscriptionLockedPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superadmin/tenants"
        element={
          <ProtectedRoute allowedRoles={["superadmin"]}>
            <TenantsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/login"
        element={!token ? <LoginPage /> : <Navigate to="/" replace />}
      />
      <Route
        path="/signup"
        element={!token ? <SignupPage /> : <Navigate to="/" replace />}
      />

      <Route
        path="/"
        element={token ? (
          <ProtectedRoute>
            <HomePage />
          </ProtectedRoute>
        ) : (
          <LandingPage />
        )}
      />
      <Route
        path="/bilty/terms"
        element={
          <ProtectedRoute>
            <BiltyTermsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/bilty/payment"
        element={
          <ProtectedRoute>
            <BiltyPaymentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/bilty"
        element={
          <ProtectedRoute>
            <BiltyPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/bilty/edit/:id"
        element={
          <ProtectedRoute>
            <BiltyEditPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/users"
        element={
          <ProtectedRoute allowedRoles={["superadmin"]}>
            <UsersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admins/new"
        element={
          <ProtectedRoute allowedRoles={["superadmin"]}>
            <CreateAdminPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superadmin/suggestions"
        element={
          <ProtectedRoute allowedRoles={["superadmin"]}>
            <SuggestionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/superadmin"
        element={
          <ProtectedRoute allowedRoles={["superadmin"]}>
            <SuperadminDashboardPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

const ToastAxiosBridge: React.FC = () => {
  const { showError } = useToast();

  useEffect(() => {
    registerExternalToastHandler(showError);
  }, [showError]);

  return null;
};

const App: React.FC = () => (
  <ToastProvider>
    <ToastAxiosBridge />
    <AuthProvider>
      <Router>
        <AppRoutes />
      </Router>
    </AuthProvider>
  </ToastProvider>
);

export default App;
