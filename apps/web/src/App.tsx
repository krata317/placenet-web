import { useEffect } from 'react';
import { Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GuestOnly, RequireRole, RequireScheduledAccount } from '@/components/guards';
import { meQueryKey } from '@/hooks/useAuth';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { AdminLayout, InstituteLayout, RecruiterLayout, StudentLayout } from '@/layouts';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/LoginPage';
import { StudentRegisterPage } from '@/pages/StudentRegisterPage';
import { InstituteRegisterPage } from '@/pages/InstituteRegisterPage';
import { RecruiterRegisterPage } from '@/pages/RecruiterRegisterPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { UnauthorizedPage } from '@/pages/UnauthorizedPage';
import { ScheduledDeletionPage } from '@/pages/ScheduledDeletionPage';
import { StudentDashboardPage } from '@/pages/student/StudentDashboardPage';
import { StudentProfilePage } from '@/pages/student/StudentProfilePage';
import { StudentRequestsPage } from '@/pages/student/StudentRequestsPage';
import { StudentRequestDetailPage } from '@/pages/student/StudentRequestDetailPage';
import { InstituteDashboardPage } from '@/pages/institute/InstituteDashboardPage';
import { InstituteOnboardingPage } from '@/pages/institute/InstituteOnboardingPage';
import { InstituteStudentsPage } from '@/pages/institute/InstituteStudentsPage';
import { InstituteStudentDetailPage } from '@/pages/institute/InstituteStudentDetailPage';
import { InstituteCoursesPage } from '@/pages/institute/InstituteCoursesPage';
import { InstituteRequestsPage } from '@/pages/institute/InstituteRequestsPage';
import { InstituteRequestDetailPage } from '@/pages/institute/InstituteRequestDetailPage';
import { InstituteShortlistPage } from '@/pages/institute/InstituteShortlistPage';
import { RecruiterDashboardPage } from '@/pages/recruiter/RecruiterDashboardPage';
import { RecruiterProfilePage } from '@/pages/recruiter/RecruiterProfilePage';
import { RecruiterRequestsPage } from '@/pages/recruiter/RecruiterRequestsPage';
import { RecruiterRequestEditorPage } from '@/pages/recruiter/RecruiterRequestEditorPage';
import { RecruiterRequestDetailPage } from '@/pages/recruiter/RecruiterRequestDetailPage';
import { StudentSetupPage } from '@/pages/student/StudentSetupPage';
import { InstituteSetupPage } from '@/pages/institute/InstituteSetupPage';
import { RecruiterSetupPage } from '@/pages/recruiter/RecruiterSetupPage';
import { AnnouncementPage } from '@/pages/announcements/AnnouncementPage';
import { AdminLoginPage } from '@/pages/admin/AdminLoginPage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { AdminRequestsPage } from '@/pages/admin/AdminRequestsPage';
import { AdminInstitutesPage } from '@/pages/admin/AdminInstitutesPage';
import { AdminRecruitersPage } from '@/pages/admin/AdminRecruitersPage';

/**
 * Listens for a 401 from any protected request and returns the visitor to the
 * sign-in page with an explanation. The server is still the authority — this
 * only spares the user from looking at panels that can no longer load.
 */
const SessionWatcher = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    const handle = () => {
      queryClient.setQueryData(meQueryKey, null);
      queryClient.clear();
      navigate('/login?expired=1', { replace: true });
    };
    window.addEventListener('placenet:session-ended', handle);
    return () => window.removeEventListener('placenet:session-ended', handle);
  }, [navigate, queryClient]);

  return null;
};

export const App = () => (
  <>
    <SessionWatcher />
    <Routes>
      {/* Public marketing pages keep the site header and footer. */}
      <Route
        element={
          <PublicLayout>
            <Outlet />
          </PublicLayout>
        }
      >
        <Route path="/" element={<LandingPage />} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Sign-in and registration use their own split frame, with no site chrome. */}
      <Route
        path="/login"
        element={
          <GuestOnly>
            <LoginPage />
          </GuestOnly>
        }
      />
      <Route
        path="/register/student"
        element={
          <GuestOnly>
            <StudentRegisterPage />
          </GuestOnly>
        }
      />
      <Route
        path="/register/institute"
        element={
          <GuestOnly>
            <InstituteRegisterPage />
          </GuestOnly>
        }
      />
      <Route
        path="/register/recruiter"
        element={
          <GuestOnly>
            <RecruiterRegisterPage />
          </GuestOnly>
        }
      />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      <Route
        path="/admin/login"
        element={
          <GuestOnly>
            <AdminLoginPage />
          </GuestOnly>
        }
      />

      {/* One-time setup: outside the layouts, because the layouts redirect here. */}
      <Route
        path="/student/setup"
        element={
          <RequireRole role="STUDENT">
            <StudentSetupPage />
          </RequireRole>
        }
      />
      <Route
        path="/institute/setup"
        element={
          <RequireRole role="INSTITUTE_ADMIN">
            <InstituteSetupPage />
          </RequireRole>
        }
      />
      <Route
        path="/recruiter/setup"
        element={
          <RequireRole role="RECRUITER">
            <RecruiterSetupPage />
          </RequireRole>
        }
      />

      <Route
        path="/account-scheduled"
        element={
          <RequireScheduledAccount>
            <ScheduledDeletionPage />
          </RequireScheduledAccount>
        }
      />

      <Route
        path="/student"
        element={
          <RequireRole role="STUDENT">
            <StudentLayout />
          </RequireRole>
        }
      >
        <Route index element={<StudentDashboardPage />} />
        <Route path="profile" element={<StudentProfilePage />} />
        <Route path="requests" element={<StudentRequestsPage />} />
        <Route path="requests/:id" element={<StudentRequestDetailPage />} />
        <Route path="chats/:channelId" element={<AnnouncementPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route
        path="/institute"
        element={
          <RequireRole role="INSTITUTE_ADMIN">
            <InstituteLayout />
          </RequireRole>
        }
      >
        <Route index element={<InstituteDashboardPage />} />
        <Route path="onboarding" element={<InstituteOnboardingPage />} />
        <Route path="students" element={<InstituteStudentsPage />} />
        <Route path="students/:id" element={<InstituteStudentDetailPage />} />
        <Route path="courses" element={<InstituteCoursesPage />} />
        <Route path="requests" element={<InstituteRequestsPage />} />
        <Route path="requests/:id" element={<InstituteRequestDetailPage />} />
        <Route path="requests/:id/shortlist" element={<InstituteShortlistPage />} />
        <Route path="chats/:channelId" element={<AnnouncementPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route
        path="/recruiter"
        element={
          <RequireRole role="RECRUITER">
            <RecruiterLayout />
          </RequireRole>
        }
      >
        <Route index element={<RecruiterDashboardPage />} />
        <Route path="profile" element={<RecruiterProfilePage />} />
        <Route path="requests" element={<RecruiterRequestsPage />} />
        <Route path="requests/new" element={<RecruiterRequestEditorPage />} />
        <Route path="requests/:id" element={<RecruiterRequestDetailPage />} />
        <Route path="requests/:id/edit" element={<RecruiterRequestEditorPage />} />
        <Route path="chats/:channelId" element={<AnnouncementPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route
        path="/admin"
        element={
          <RequireRole role="PLACENET_ADMIN">
            <AdminLayout />
          </RequireRole>
        }
      >
        <Route index element={<AdminDashboardPage />} />
        <Route path="requests" element={<AdminRequestsPage />} />
        <Route path="institutes" element={<AdminInstitutesPage />} />
        <Route path="recruiters" element={<AdminRecruitersPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
    </Routes>
  </>
);
