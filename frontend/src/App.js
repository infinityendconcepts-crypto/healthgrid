import React from "react";
import "@/index.css";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Toaster } from "sonner";

import Landing from "@/pages/Landing";
import Login from "@/pages/Login";
import PublicTrack from "@/pages/PublicTrack";
import PatientPortal from "@/pages/PatientPortal";
import NationalDashboard from "@/pages/NationalDashboard";
import FacilityDashboard from "@/pages/FacilityDashboard";
import ClinicDashboard from "@/pages/ClinicDashboard";
import ReferralList from "@/pages/ReferralList";
import ReferralDetail from "@/pages/ReferralDetail";
import NewReferral from "@/pages/NewReferral";
import PatientList from "@/pages/PatientList";
import NewPatient from "@/pages/NewPatient";
import EditPatient from "@/pages/EditPatient";
import PatientDetail from "@/pages/PatientDetail";
import Insights from "@/pages/Insights";
import Interop from "@/pages/Interop";
import Compliance from "@/pages/Compliance";
import Facilities from "@/pages/Facilities";
import Outbreak from "@/pages/Outbreak";
import Incidents from "@/pages/Incidents";
import Marketplace from "@/pages/Marketplace";
import Notifications from "@/pages/Notifications";
import OfflineDrafts from "@/pages/OfflineDrafts";
import Platform from "@/pages/Platform";
import Shell from "@/components/Shell";
import { getToken, getUser } from "@/lib/api";
import { I18nProvider } from "@/lib/i18n";

function Protected({ children }) {
  const token = getToken();
  const user = getUser();
  const location = useLocation();
  if (!token || !user) return <Navigate to="/login" state={{ from: location }} replace />;
  return <Shell>{children}</Shell>;
}

function RoleLanding() {
  const u = getUser();
  if (!u) return <Navigate to="/login" replace />;
  if (u.role === "doh") return <Navigate to="/app/national" replace />;
  if (u.role === "hospital_admin" || u.role === "hospital") return <Navigate to="/app/facility" replace />;
  return <Navigate to="/app/clinic" replace />;
}

export default function App() {
  return (
    <I18nProvider>
      <BrowserRouter>
        <Toaster position="top-right" richColors />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/track" element={<PatientPortal />} />
          <Route path="/track/:id" element={<PublicTrack />} />

          <Route path="/app" element={<Protected><RoleLanding /></Protected>} />
          <Route path="/app/national" element={<Protected><NationalDashboard /></Protected>} />
          <Route path="/app/facility" element={<Protected><FacilityDashboard /></Protected>} />
          <Route path="/app/clinic" element={<Protected><ClinicDashboard /></Protected>} />
          <Route path="/app/facilities" element={<Protected><Facilities /></Protected>} />
          <Route path="/app/referrals" element={<Protected><ReferralList /></Protected>} />
          <Route path="/app/referrals/new" element={<Protected><NewReferral /></Protected>} />
          <Route path="/app/referrals/:id" element={<Protected><ReferralDetail /></Protected>} />
          <Route path="/app/patients" element={<Protected><PatientList /></Protected>} />
          <Route path="/app/patients/new" element={<Protected><NewPatient /></Protected>} />
          <Route path="/app/patients/:id/edit" element={<Protected><EditPatient /></Protected>} />
          <Route path="/app/patients/:id" element={<Protected><PatientDetail /></Protected>} />
          <Route path="/app/insights" element={<Protected><Insights /></Protected>} />
          <Route path="/app/outbreak" element={<Protected><Outbreak /></Protected>} />
          <Route path="/app/interop" element={<Protected><Interop /></Protected>} />
          <Route path="/app/marketplace" element={<Protected><Marketplace /></Protected>} />
          <Route path="/app/notifications" element={<Protected><Notifications /></Protected>} />
          <Route path="/app/incidents" element={<Protected><Incidents /></Protected>} />
          <Route path="/app/compliance" element={<Protected><Compliance /></Protected>} />
          <Route path="/app/drafts" element={<Protected><OfflineDrafts /></Protected>} />
          <Route path="/app/platform" element={<Protected><Platform /></Protected>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </I18nProvider>
  );
}
