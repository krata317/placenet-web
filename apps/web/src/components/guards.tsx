import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Role } from '@placenet/shared';
import { dashboardPathFor, useCurrentUser } from '@/hooks/useAuth';
import { Spinner } from '@/components/ui/feedback';

export const FullPageLoader = () => (
  <div className="flex min-h-screen items-center justify-center bg-background">
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Spinner />
      Loading Placenet
    </div>
  </div>
);

export const RequireRole = ({ role, children }: { role: Role; children: ReactNode }) => {
  const { user, isLoading } = useCurrentUser();
  const location = useLocation();

  if (isLoading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.role !== role) return <Navigate to="/unauthorized" replace />;
  // A scheduled account has no portal. It can only reach the cancellation screen.
  if (user.deletionScheduledAt) return <Navigate to="/account-scheduled" replace />;

  return <>{children}</>;
};

/**
 * The one screen a scheduled account may open. Anyone who is not scheduled is
 * sent back to their normal workspace.
 */
export const RequireScheduledAccount = ({ children }: { children: ReactNode }) => {
  const { user, isLoading } = useCurrentUser();

  if (isLoading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.deletionScheduledAt) return <Navigate to={dashboardPathFor(user.role)} replace />;

  return <>{children}</>;
};

export const GuestOnly = ({ children }: { children: ReactNode }) => {
  const { user, isLoading } = useCurrentUser();
  const location = useLocation();

  if (isLoading) return <FullPageLoader />;
  if (user) {
    // A scheduled account has one screen; send it there instead of bouncing
    // through its dashboard.
    if (user.deletionScheduledAt) return <Navigate to="/account-scheduled" replace />;
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from ?? dashboardPathFor(user.role)} replace />;
  }

  return <>{children}</>;
};
