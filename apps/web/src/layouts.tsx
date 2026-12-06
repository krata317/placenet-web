import { Navigate, Outlet } from 'react-router-dom';
import {
  Bell,
  Building2,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  Send,
  UserPlus,
  UserRound,
  Users,
  Wrench,
} from 'lucide-react';
import { AppShell, type NavItem } from '@/components/layout/AppShell';
import { useCurrentUser } from '@/hooks/useAuth';

const studentNav: NavItem[] = [
  { to: '/student', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/student/profile', label: 'Profile', icon: UserRound },
  { to: '/student/notifications', label: 'Notifications', icon: Bell },
];

const instituteNav: NavItem[] = [
  { to: '/institute', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/institute/onboarding', label: 'Join requests', icon: UserPlus },
  { to: '/institute/students', label: 'Students', icon: Users },
  { to: '/institute/skills', label: 'Skills', icon: Wrench },
  { to: '/institute/courses', label: 'Courses', icon: GraduationCap },
  { to: '/institute/requests', label: 'Hiring requests', icon: ClipboardList },
  { to: '/institute/dispatches', label: 'Dispatches', icon: Send },
];

const recruiterNav: NavItem[] = [
  { to: '/recruiter', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/recruiter/profile', label: 'Company profile', icon: Building2 },
  { to: '/recruiter/requests', label: 'Hiring requests', icon: ListChecks },
];

const adminNav: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/requests', label: 'Requests', icon: ClipboardCheck },
  { to: '/admin/institutes', label: 'Institutes', icon: GraduationCap },
  { to: '/admin/recruiters', label: 'Recruiters', icon: Users },
];

/**
 * An account that has not finished its one-time setup cannot use the workspace:
 * every area redirects to the setup screen until it is done.
 */
export const StudentLayout = () => {
  const { user } = useCurrentUser();
  if (user?.needsSetup) return <Navigate to="/student/setup" replace />;
  return (
    <AppShell roleLabel="Student" navItems={studentNav}>
      <Outlet />
    </AppShell>
  );
};

export const InstituteLayout = () => {
  const { user } = useCurrentUser();
  if (user?.needsSetup) return <Navigate to="/institute/setup" replace />;
  return (
    <AppShell
      roleLabel="Institute administrator"
      navItems={instituteNav}
      sectionAliases={{ '/institute/roles': 'Hiring requests' }}
    >
      <Outlet />
    </AppShell>
  );
};

export const RecruiterLayout = () => {
  const { user } = useCurrentUser();
  if (user?.needsSetup) return <Navigate to="/recruiter/setup" replace />;
  return (
    <AppShell roleLabel="Recruiter" navItems={recruiterNav}>
      <Outlet />
    </AppShell>
  );
};

export const AdminLayout = () => (
  <AppShell roleLabel="Placenet administrator" navItems={adminNav}>
    <Outlet />
  </AppShell>
);
