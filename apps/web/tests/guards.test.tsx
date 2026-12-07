import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { AuthUser } from '@placenet/shared';

const authState: { user: AuthUser | null; isLoading: boolean } = { user: null, isLoading: false };

vi.mock('@/hooks/useAuth', () => ({
  useCurrentUser: () => authState,
  dashboardPathFor: (role: string) =>
    role === 'INSTITUTE_ADMIN' ? '/institute' : role === 'RECRUITER' ? '/recruiter' : '/student',
  meQueryKey: ['auth', 'me'],
}));

const { RequireRole, GuestOnly } = await import('@/components/guards');

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>Login screen</p>} />
        <Route path="/unauthorized" element={<p>Not allowed</p>} />
        <Route path="/student" element={<p>Student dashboard</p>} />
        <Route path="/recruiter" element={<p>Recruiter dashboard</p>} />
        <Route path="/institute" element={<p>Institute dashboard</p>} />
        <Route path="/account-scheduled" element={<p>Scheduled for deletion</p>} />
        <Route
          path="/guard/student"
          element={
            <RequireRole role="STUDENT">
              <p>Protected student area</p>
            </RequireRole>
          }
        />
        <Route
          path="/guest"
          element={
            <GuestOnly>
              <p>Sign in form</p>
            </GuestOnly>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

const studentUser: AuthUser = {
  id: 'stu_1',
  role: 'STUDENT',
  email: 'asha@example.edu',
  displayName: 'Asha Verma',
  institute: null,
  emailNotifications: true,
    twoFactorEnabled: false,
  deletionScheduledAt: null,
  needsSetup: false,
  deletionSource: null,
};

const instituteAdmin: AuthUser = {
  id: 'iad_1',
  role: 'INSTITUTE_ADMIN',
  email: 'admin@example.edu',
  displayName: 'Placement Administrator',
  username: 'admin',
  institute: { id: 'ins_1', name: 'Northfield Institute', aisheCode: 'C-6560', state: 'Karnataka', district: 'Bengaluru', scoreType: 'PERCENTAGE', scoreScale: null },
  emailNotifications: true,
    twoFactorEnabled: false,
  deletionScheduledAt: null,
  needsSetup: false,
  deletionSource: null,
};

describe('RequireRole', () => {
  beforeEach(() => {
    authState.user = null;
    authState.isLoading = false;
  });

  it('sends an anonymous visitor to the login screen', () => {
    renderAt('/guard/student');

    expect(screen.getByText('Login screen')).toBeInTheDocument();
    expect(screen.queryByText('Protected student area')).not.toBeInTheDocument();
  });

  it('shows a loading state instead of flashing a redirect while the session is checked', () => {
    authState.isLoading = true;
    renderAt('/guard/student');

    expect(screen.getByText(/loading placenet/i)).toBeInTheDocument();
  });

  it('sends a signed-in user of the wrong role to the unauthorized page', () => {
    authState.user = { ...studentUser, role: 'RECRUITER' };
    renderAt('/guard/student');

    expect(screen.getByText('Not allowed')).toBeInTheDocument();
  });

  it('renders the protected content for the right role', () => {
    authState.user = studentUser;
    renderAt('/guard/student');

    expect(screen.getByText('Protected student area')).toBeInTheDocument();
  });

  it('sends an account scheduled for deletion to the deletion screen, not the portal', () => {
    authState.user = { ...studentUser, deletionScheduledAt: '2026-12-14T00:00:00.000Z' };
    renderAt('/guard/student');

    expect(screen.getByText('Scheduled for deletion')).toBeInTheDocument();
    expect(screen.queryByText('Protected student area')).not.toBeInTheDocument();
  });
});

describe('GuestOnly', () => {
  beforeEach(() => {
    authState.user = null;
    authState.isLoading = false;
  });

  it('shows the form to an anonymous visitor', () => {
    renderAt('/guest');

    expect(screen.getByText('Sign in form')).toBeInTheDocument();
  });

  it('redirects an already signed-in student to their own dashboard', () => {
    authState.user = studentUser;
    renderAt('/guest');

    expect(screen.getByText('Student dashboard')).toBeInTheDocument();
    expect(screen.queryByText('Sign in form')).not.toBeInTheDocument();
  });

  it('sends an institute administrator to the institute dashboard', () => {
    authState.user = instituteAdmin;
    renderAt('/guest');

    expect(screen.getByText('Institute dashboard')).toBeInTheDocument();
  });
});
