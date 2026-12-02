import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AuthContext, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { SearchProvider } from "./context/SearchContext";
import { listenForForegroundMessages } from "./services/pushNotificationService";
import { useToast } from "./context/ToastContext";
import ReportsPage from "./pages/reports/ReportsPage";
import ProtectedRoute from "./components/ProtectedRoute";
import DashboardLayout from "./components/DashboardLayout";
import api from "./services/api";
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import ForgotPassword from "./pages/auth/ForgotPassword";
import OAuthCallbackPage from "./pages/OAuthCallbackPage";

import EquipmentDiscovery from "./pages/sharing/EquipmentDiscovery";
import ExternalBookingPage from "./pages/sharing/ExternalBookingPage";
import SharingManagement from "./pages/sharing/SharingManagement";
import AccessRequests from "./pages/sharing/AccessRequests";
import SharingAgreements from "./pages/sharing/SharingAgreements";
import ProfilePage from "./pages/profile/ProfilePage";
import AccountSettings from "./pages/profile/AccountSettings";
import RoleBasedAccess from "./components/RoleBasedAccess";
import InvoicesPage from "./pages/billing/InvoicesPage";

import StudentEquipmentsPage from "./pages/student/StudentEquipmentsPage";
import StudentBookingPage from "./pages/student/StudentBookingPage";
import StudentBookingHistoryPage from "./pages/student/StudentBookingHistoryPage";
import EquipmentSchedulePage from "./pages/equipment/EquipmentSchedulePage";

import StaffEquipmentsPage from "./pages/staff/StaffEquipmentsPage";
import StaffBookingsPage from "./pages/staff/StaffBookingsPage";
import CreateEquipmentPage from "./pages/staff/CreateEquipmentPage";

import AdminEquipmentsPage from "./pages/admin/AdminEquipmentsPage";
import AdminRoleRequestsPage from "./pages/admin/AdminRoleRequestsPage";
import AdminBookingsPage from "./pages/admin/AdminBookingsPage";
import AdminAccountsPage from "./pages/admin/AdminAccountsPage";
import LiveUtilizationPage from "./pages/utilization/LiveUtilizationPage";
import UtilizationAnalyticsPage from "./pages/analytics/UtilizationAnalyticsPage";
import CrossInstitutionDiscoveryPage from "./pages/sharing/CrossInstitutionDiscoveryPage";
import SharingAgreementsPage from "./pages/sharing/SharingAgreementsPage";
import SharingAnalyticsPage from "./pages/sharing/SharingAnalyticsPage";
import NotificationCenterPage from "./pages/notifications/NotificationCenterPage";
import NotificationPreferencesPage from "./pages/notifications/NotificationPreferencesPage";  

import StudentDashboard from "./pages/dashboards/StudentDashboard";
import LabTechnicianDashboard from "./pages/dashboards/LabTechnicianDashboard";
import LabManagerDashboard from "./pages/dashboards/LabManagerDashboard";
import DepartmentHeadDashboard from "./pages/dashboards/DepartmentHeadDashboard";
import InstitutionAdminDashboard from "./pages/dashboards/InstitutionAdminDashboard";
import SystemAdminDashboard from "./pages/dashboards/SystemAdminDashboard";
import WorkOrders from "./pages/maintenance/WorkOrders";
import CreateWorkOrder from "./pages/maintenance/CreateWorkOrder";
import WorkOrderDetails from "./pages/maintenance/WorkOrderDetails";
import MaintenanceDashboard from "./pages/maintenance/MaintenanceDashboard";
import MaintenanceRequests from "./pages/maintenance/MaintenanceRequests";

import CalibrationDashboard from "./pages/calibration/CalibrationDashboard";
import CalibrationRecords from "./pages/calibration/CalibrationRecords";
import TechnicianTasks from "./pages/calibration/TechnicianTasks";
import CostBillingPage from "./pages/billing/CostBillingPage";
import MyChargesPage from "./pages/billing/MyChargesPage";

import "./App.css";
import "./components/dashboard/Dashboard.css";
import TechnicianAccessRequest from "./pages/auth/TechnicianAccessRequest";

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const response = await api.get("/api/users/me");
      setUser(response.data);
      return response.data;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    api
      .get("/api/users/me")
      .then((response) => {
        if (!ignore) {
          setUser(response.data);
        }
      })
      .catch(() => {
        if (!ignore) {
          localStorage.removeItem("token");
          setUser(null);
        }
      })
      .finally(() => {
        if (!ignore) {
          setLoading(false);
        }
      });

    const handleUnauthorized = () => {
      setUser(null);
    };
    window.addEventListener("auth:unauthorized", handleUnauthorized);

    return () => {
      ignore = true;
      window.removeEventListener("auth:unauthorized", handleUnauthorized);
    };
  }, []);

  async function login(credentials) {
    const response = await api.post("/api/auth/mylogin", credentials);
    if (response.data?.token) {
      localStorage.setItem("token", response.data.token);
    }
    return refreshUser();
  }

  async function register(details) {
    return api.post("/api/auth/myregister", details);
  }

  async function logout() {
    try {
      await api.post("/api/auth/logout");
    } catch (error) {
      console.error("Logout request failed:", error);
    } finally {
      localStorage.removeItem("token");
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        refreshUser,
        isAuthenticated: Boolean(user),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

function RoleDefaultRedirect() {
  const { user } = useAuth();

  switch (user?.role) {
    case "RESEARCHER_STUDENT":
      return <Navigate to="/dashboard/student" replace />;
    case "LAB_TECHNICIAN":
      return <Navigate to="/dashboard/technician" replace />;
    case "LAB_MANAGER":
      return <Navigate to="/dashboard/lab-manager" replace />;
    case "DEPARTMENT_HEAD":
      return <Navigate to="/dashboard/department-head" replace />;
    case "INSTITUTION_ADMINISTRATOR":
      return <Navigate to="/dashboard/institution-admin" replace />;
    case "SYSTEM_ADMINISTRATOR":
      return <Navigate to="/dashboard/admin" replace />;
    default:
      return <Navigate to="/login" replace />;
  }
}

function ForegroundNotificationListener() {
  const { user } = useAuth();
  const { info } = useToast();

  useEffect(() => {
    if (!user) return;

    let unsubscribe = () => {};
    let mounted = true;

    listenForForegroundMessages((payload) => {
      if (!mounted) return;

      const title = payload.notification?.title || "New Notification";
      const message = payload.notification?.body || "You have a new notification.";

      info(`${title}: ${message}`);
    })
      .then((cleanup) => {
        if (mounted) {
          unsubscribe = cleanup;
        } else {
          cleanup();
        }
      })
      .catch((error) => {
        console.error("Foreground notification listener failed:", error);
      });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [user, info]);

  return null;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route
        path="/technician-access-request"
        element={<TechnicianAccessRequest />}
      />
      <Route
        path="/request-access"
        element={<TechnicianAccessRequest />}
      />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
          <Route
              path="sharing/discovery"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "RESEARCHER_STUDENT",
                          "LAB_TECHNICIAN",
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR",
                      ]}
                  >
                      <EquipmentDiscovery />
                  </ProtectedRoute>
              }
          />
          <Route
              path="sharing/external-booking"
              element={
                  <ProtectedRoute allowedRoles={["RESEARCHER_STUDENT"]}>
                      <ExternalBookingPage />
                  </ProtectedRoute>
              }
          />
          <Route
              path="sharing/manage"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR",
                      ]}
                  >
                      <SharingManagement />
                  </ProtectedRoute>
              }
          />
          <Route
              path="sharing/requests"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "RESEARCHER_STUDENT",
                          "LAB_TECHNICIAN",
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR",
                      ]}
                  >
                      <AccessRequests />
                  </ProtectedRoute>
              }
          />

          <Route
              path="sharing/agreements"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "RESEARCHER_STUDENT",
                          "LAB_TECHNICIAN",
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR",
                      ]}
                  >
                      <SharingAgreements />
                  </ProtectedRoute>
              }
          />
          {/* Maintenance Work Orders */}
          <Route
              path="maintenance"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "LAB_MANAGER",
                          "LAB_TECHNICIAN",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR"
                      ]}
                  >
                      <MaintenanceDashboard />
                  </ProtectedRoute>
              }
          />
          <Route
              path="maintenance/work-orders"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "LAB_TECHNICIAN",
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR"
                      ]}
                  >
                      <WorkOrders />
                  </ProtectedRoute>
              }
          />
          <Route
              path="maintenance/work-orders/new"
              element={
                  <ProtectedRoute allowedRoles={["LAB_MANAGER"]}>
                      <CreateWorkOrder />
                  </ProtectedRoute>
              }
          />
          <Route
              path="maintenance/work-orders/:id"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "LAB_TECHNICIAN",
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR"
                      ]}
                  >
                      <WorkOrderDetails />
                  </ProtectedRoute>
              }
          />
          <Route
              path="maintenance/requests"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "RESEARCHER_STUDENT",
                          "LAB_TECHNICIAN",
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR"
                      ]}
                  >
                      <MaintenanceRequests />
                  </ProtectedRoute>
              }
          />
          {/* Calibration */}
          <Route
              path="calibration"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "LAB_MANAGER",
                          "LAB_TECHNICIAN",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR"
                      ]}
                  >
                      <CalibrationDashboard />
                  </ProtectedRoute>
              }
          />

          <Route
              path="calibration/records"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR"
                      ]}
                  >
                      <CalibrationRecords />
                  </ProtectedRoute>
              }
          />

          <Route
              path="calibration/tasks"
              element={
                  <ProtectedRoute allowedRoles={["LAB_TECHNICIAN"]}>
                      <TechnicianTasks />
                  </ProtectedRoute>
              }
          />
          <Route
              path="billing"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR",
                      ]}
                  >
                      <CostBillingPage />
                  </ProtectedRoute>
              }
          />
          <Route
              path="my-charges"
              element={
                  <ProtectedRoute
                      allowedRoles={[
                          "RESEARCHER_STUDENT",
                          "LAB_TECHNICIAN",
                          "LAB_MANAGER",
                          "DEPARTMENT_HEAD",
                          "INSTITUTION_ADMINISTRATOR",
                          "SYSTEM_ADMINISTRATOR",
                      ]}
                  >
                      <MyChargesPage />
                  </ProtectedRoute>
              }
          />
        <Route index element={<RoleDefaultRedirect />} />

        {/* Dedicated standalone equipment creation page */}
        <Route
          path="equipment/create"
          element={
            <ProtectedRoute
              allowedRoles={[
                "LAB_TECHNICIAN",
                "LAB_MANAGER",
                "DEPARTMENT_HEAD",
                "INSTITUTION_ADMINISTRATOR",
                "SYSTEM_ADMINISTRATOR",
              ]}
            >
              <CreateEquipmentPage />
            </ProtectedRoute>
          }
        />

        {/* Dedicated standalone equipment schedule calendar page */}
        <Route
          path="equipment/:id/schedule"
          element={
            <ProtectedRoute>
              <EquipmentSchedulePage />
            </ProtectedRoute>
          }
        />

        {/* Live Utilization Telemetry & Monitoring */}
        <Route
          path="utilization"
          element={
            <ProtectedRoute>
              <LiveUtilizationPage />
            </ProtectedRoute>
          }
        />

        {/* Analytics Engine */}
        <Route
          path="analytics"
          element={
            <ProtectedRoute
              allowedRoles={[
                "LAB_MANAGER",
                "DEPARTMENT_HEAD",
                "INSTITUTION_ADMINISTRATOR",
                "SYSTEM_ADMINISTRATOR",
              ]}
            >
              <UtilizationAnalyticsPage />
            </ProtectedRoute>
          }
        />

        {/* Reports */}
        <Route
          path="reports"
          element={
            <ProtectedRoute
              allowedRoles={[
                "LAB_TECHNICIAN",
                "LAB_MANAGER",
                "DEPARTMENT_HEAD",
                "INSTITUTION_ADMINISTRATOR",
                "SYSTEM_ADMINISTRATOR",
              ]}
            >
              <ReportsPage />
            </ProtectedRoute>
          }
        />

        {/* Billing and Invoices */}
        <Route
          path="billing/invoices"
          element={
            <ProtectedRoute
              allowedRoles={[
                "LAB_MANAGER",
                "DEPARTMENT_HEAD",
                "INSTITUTION_ADMINISTRATOR",
              ]}
            >
              <InvoicesPage />
            </ProtectedRoute>
          }
        />

        {/* Cross-Institution Equipment Sharing & External Booking (legacy aliases) */}
        <Route
          path="sharing/cross-institution"
          element={
            <ProtectedRoute
              allowedRoles={[
                "DEPARTMENT_HEAD",
                "SYSTEM_ADMINISTRATOR",
              ]}
            >
              <CrossInstitutionDiscoveryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="sharing/contracts-overview"
          element={
            <ProtectedRoute
              allowedRoles={[
                "INSTITUTION_ADMINISTRATOR",
                "DEPARTMENT_HEAD",
                "LAB_MANAGER",
                "LAB_TECHNICIAN",
                "SYSTEM_ADMINISTRATOR",
              ]}
            >
              <SharingAgreementsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="sharing/analytics"
          element={
            <ProtectedRoute
              allowedRoles={[
                "LAB_MANAGER",
                "DEPARTMENT_HEAD",
                "INSTITUTION_ADMINISTRATOR",
                "SYSTEM_ADMINISTRATOR",
              ]}
            >
              <SharingAnalyticsPage />
            </ProtectedRoute>
          }
        />

        {/* Student Routes */}
        <Route
          path="student"
          element={
            <ProtectedRoute allowedRoles={["RESEARCHER_STUDENT"]}>
              <StudentDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="student/equipments"
          element={
            <ProtectedRoute allowedRoles={["RESEARCHER_STUDENT"]}>
              <StudentEquipmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="book/:id"
          element={
            <ProtectedRoute allowedRoles={["RESEARCHER_STUDENT", "LAB_TECHNICIAN", "LAB_MANAGER", "DEPARTMENT_HEAD", "INSTITUTION_ADMINISTRATOR", "SYSTEM_ADMINISTRATOR"]}>
              <StudentBookingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="student/book/:id"
          element={
            <ProtectedRoute allowedRoles={["RESEARCHER_STUDENT", "LAB_TECHNICIAN", "LAB_MANAGER", "DEPARTMENT_HEAD", "INSTITUTION_ADMINISTRATOR", "SYSTEM_ADMINISTRATOR"]}>
              <StudentBookingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="student/bookings"
          element={
            <ProtectedRoute allowedRoles={["RESEARCHER_STUDENT"]}>
              <StudentBookingHistoryPage />
            </ProtectedRoute>
          }
        />

        {/* Lab Technician Routes */}
        <Route
          path="technician"
          element={
            <ProtectedRoute allowedRoles={["LAB_TECHNICIAN"]}>
              <LabTechnicianDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="technician/equipments"
          element={
            <ProtectedRoute allowedRoles={["LAB_TECHNICIAN"]}>
              <StaffEquipmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="technician/bookings"
          element={
            <ProtectedRoute allowedRoles={["LAB_TECHNICIAN"]}>
              <StaffBookingsPage />
            </ProtectedRoute>
          }
        />

        {/* Lab Manager Routes */}
        <Route
          path="lab-manager"
          element={
            <ProtectedRoute allowedRoles={["LAB_MANAGER"]}>
              <LabManagerDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="lab-manager/equipments"
          element={
            <ProtectedRoute allowedRoles={["LAB_MANAGER"]}>
              <StaffEquipmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="lab-manager/bookings"
          element={
            <ProtectedRoute allowedRoles={["LAB_MANAGER"]}>
              <StaffBookingsPage />
            </ProtectedRoute>
          }
        />

        {/* Department Head Routes */}
        <Route
          path="department-head"
          element={
            <ProtectedRoute allowedRoles={["DEPARTMENT_HEAD"]}>
              <DepartmentHeadDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="department-head/equipments"
          element={
            <ProtectedRoute allowedRoles={["DEPARTMENT_HEAD"]}>
              <StaffEquipmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="department-head/bookings"
          element={
            <ProtectedRoute allowedRoles={["DEPARTMENT_HEAD"]}>
              <StaffBookingsPage />
            </ProtectedRoute>
          }
        />

        {/* Institution Administrator Routes */}
        <Route
          path="institution-admin"
          element={
            <ProtectedRoute allowedRoles={["INSTITUTION_ADMINISTRATOR"]}>
              <InstitutionAdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="institution-admin/equipments"
          element={
            <ProtectedRoute allowedRoles={["INSTITUTION_ADMINISTRATOR"]}>
              <StaffEquipmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="institution-admin/bookings"
          element={
            <ProtectedRoute allowedRoles={["INSTITUTION_ADMINISTRATOR"]}>
              <StaffBookingsPage />
            </ProtectedRoute>
          }
        />

        {/* System Administrator Routes */}
        <Route
          path="admin"
          element={
            <ProtectedRoute allowedRoles={["SYSTEM_ADMINISTRATOR"]}>
              <SystemAdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="system-admin"
          element={<Navigate to="/dashboard/admin" replace />}
        />
        <Route
          path="admin/equipments"
          element={
            <ProtectedRoute allowedRoles={["SYSTEM_ADMINISTRATOR"]}>
              <AdminEquipmentsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/role-requests"
          element={
            <ProtectedRoute allowedRoles={["SYSTEM_ADMINISTRATOR"]}>
              <AdminRoleRequestsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/bookings"
          element={
            <ProtectedRoute allowedRoles={["SYSTEM_ADMINISTRATOR"]}>
              <AdminBookingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="admin/accounts"
          element={
            <ProtectedRoute allowedRoles={["SYSTEM_ADMINISTRATOR"]}>
              <AdminAccountsPage />
            </ProtectedRoute>
          }
        />

        {/* Notification Preferences */}
        <Route
          path="notifications/preferences"
          element={
            <ProtectedRoute>
              <NotificationPreferencesPage />
            </ProtectedRoute>
          }
        />


        {/* Notification Center */}
        <Route
          path="notifications"
          element={
            <ProtectedRoute>
              <NotificationCenterPage />
            </ProtectedRoute>
          }
        />

        {/* Profile & Account Settings Routes */}
        <Route
          path="profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="account-settings"
          element={
            <ProtectedRoute>
              <AccountSettings />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route
        path="/forgot-password"
        element={<ForgotPassword />}
      />

      <Route
        path="/oauth/callback"
        element={<OAuthCallbackPage />}
      />
      <Route
        path="/oauth2/callback"
        element={<OAuthCallbackPage />}
      />

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <SearchProvider>
          <ForegroundNotificationListener />
          <AppRoutes />
        </SearchProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
