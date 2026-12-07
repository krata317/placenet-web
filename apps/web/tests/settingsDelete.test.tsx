import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AuthUser } from '@placenet/shared';

/**
 * The deletion section is destructive, so its guards are pinned here: students
 * cannot delete themselves, the section explains the 14-day window, and the
 * final button stays disabled until the password is present and DELETE typed.
 */

const authState: { user: AuthUser | null; isLoading: boolean } = { user: null, isLoading: false };
const navigate = vi.fn();

vi.mock('@/hooks/useAuth', () => ({
  useCurrentUser: () => authState,
  meQueryKey: ['auth', 'me'],
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigate };
});

const post = vi.fn((path: string, body?: unknown) => Promise.resolve({ deletionScheduledAt: '2026-12-14T00:00:00.000Z' }));
const get = vi.fn((path: string) => {
  if (path === '/settings/notifications') return Promise.resolve({ emailNotifications: true });
  if (path === '/institute/banned-emails') return Promise.resolve({ items: [] });
  return Promise.resolve({
    id: 'ins_1',
    aisheCode: 'T-1',
    name: 'Northfield',
    state: 'Karnataka',
    district: 'Bengaluru',
    website: null,
    contactEmail: null,
    contactPhone: null,
    scoreType: 'PERCENTAGE',
    scoreScale: null,
  });
});

vi.mock('@/lib/api', () => ({
  api: {
    get: (path: string) => get(path),
    post: (path: string, body?: unknown) => post(path, body),
    put: vi.fn(() => Promise.resolve({})),
    patch: vi.fn(() => Promise.resolve({})),
    delete: vi.fn(() => Promise.resolve(undefined)),
  },
  ApiError: class ApiError extends Error {
    status = 400;
    code = 'BAD_REQUEST';
    fieldErrors: { path: string; message: string }[] = [];
  },
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong'),
}));

const { SettingsPage } = await import('@/pages/SettingsPage');

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const student: AuthUser = {
  id: 'stu_1',
  role: 'STUDENT',
  email: 'asha@example.test',
  displayName: 'Asha Verma',
  emailNotifications: true,
    twoFactorEnabled: false,
  institute: null,
  deletionScheduledAt: null,
  needsSetup: false,
  deletionSource: null,
};

const admin: AuthUser = {
  id: 'iad_1',
  role: 'INSTITUTE_ADMIN',
  email: 'admin@example.test',
  displayName: 'Placement Admin',
  emailNotifications: true,
    twoFactorEnabled: false,
  username: 'admin',
  institute: { id: 'ins_1', name: 'Northfield', aisheCode: 'T-1', state: 'Karnataka', district: 'Bengaluru', scoreType: 'PERCENTAGE', scoreScale: null },
  deletionScheduledAt: null,
  needsSetup: false,
  deletionSource: null,
};

describe('account deletion settings', () => {
  beforeEach(() => {
    post.mockClear();
    navigate.mockClear();
    authState.isLoading = false;
  });

  it('tells a student that their placement team manages the account', async () => {
    authState.user = student;
    renderPage();

    expect(await screen.findByText(/Your placement team manages this account/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /schedule deletion/i })).not.toBeInTheDocument();
  });

  it('explains the 14-day window and keeps the button disabled until confirmed', async () => {
    authState.user = admin;
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Schedule deletion' })).toBeInTheDocument();
    expect(screen.getByText(/Nothing is deleted for 14 days/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Schedule deletion$/i }));

    const confirmButton = await screen.findByRole('button', { name: /^Confirm deletion$/i });
    expect(confirmButton).toBeDisabled();

    await user.type(screen.getByLabelText(/Your password/i), 'AdminPass2026');
    expect(confirmButton).toBeDisabled();

    await user.type(screen.getByLabelText(/Type DELETE to confirm/i), 'DELETE');
    expect(confirmButton).toBeEnabled();
  });

  it('posts only the password and the confirmation word, then leaves the page', async () => {
    authState.user = admin;
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /^Schedule deletion$/i }));
    await user.type(screen.getByLabelText(/Your password/i), 'AdminPass2026');
    await user.type(screen.getByLabelText(/Type DELETE to confirm/i), 'DELETE');
    await user.click(screen.getByRole('button', { name: /^Confirm deletion$/i }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/settings/delete-account', {
        password: 'AdminPass2026',
        confirm: 'DELETE',
      }),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/login?deletion=scheduled', { replace: true }));
  });
});
