import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import type { LucideIcon } from 'lucide-react';
import { LogOut, Menu, Settings, X } from 'lucide-react';
import { motion } from 'framer-motion';
import { Logo } from '@/components/brand';
import { Avatar } from '@/components/ui/avatar';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { useCurrentUser, useLogout } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const settingsPath = (role: string | undefined): string => {
  if (role === 'STUDENT') return '/student/settings';
  if (role === 'RECRUITER') return '/recruiter/settings';
  if (role === 'PLACENET_ADMIN') return '/admin/settings';
  return '/institute/settings';
};

const NavRow = ({ item }: { item: NavItem }) => (
  <NavLink
    to={item.to}
    end={item.end}
    className={({ isActive }) =>
      cn(
        'group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors duration-150',
        isActive
          ? 'bg-accent text-accent-foreground'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )
    }
  >
    {({ isActive }) => (
      <>
        <span
          className={cn(
            'absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-primary transition-opacity',
            isActive ? 'opacity-100' : 'opacity-0',
          )}
        />
        <item.icon className="h-4 w-4 shrink-0" strokeWidth={1.9} />
        <span className="truncate">{item.label}</span>
      </>
    )}
  </NavLink>
);

export const AppShell = ({
  roleLabel,
  navItems,
  children,
}: {
  roleLabel: string;
  navItems: NavItem[];
  children: ReactNode;
}) => {
  const { user } = useCurrentUser();
  const logout = useLogout();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const currentSection = useMemo(() => {
    const settings = { to: settingsPath(user?.role), label: 'Settings' };
    // An index route (`end: true`) only matches its own path; otherwise every
    // sub-page of the workspace would be labelled "Overview".
    const matches = (item: { to: string; end?: boolean }) =>
      item.end
        ? location.pathname === item.to
        : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);

    const match = [...navItems, settings]
      .sort((a, b) => b.to.length - a.to.length)
      .find(matches);
    if (match) return match.label;
    // Conversations belong to a request, so they have no nav entry of their own.
    if (location.pathname.includes('/chats/')) return 'Conversation';
    return roleLabel;
  }, [location.pathname, navItems, roleLabel, user?.role]);

  // The header and the sidebar footer identify the workspace: an institute
  // shows its institute, everyone else shows their own name.
  const identity =
    user?.role === 'INSTITUTE_ADMIN'
      ? user.institute?.name ?? user.displayName
      : user?.displayName ?? user?.institute?.name ?? roleLabel;

  const sidebar = (
    <>
      <div className="px-4 pb-5 pt-5">
        <Link to="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo subtitle={roleLabel} />
        </Link>
      </div>

      <div className="px-3">
        <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Workspace
        </p>
        <nav className="flex flex-col gap-0.5">
          {navItems.map((item) => (
            <NavRow key={item.to} item={item} />
          ))}
        </nav>
      </div>

      <div className="mt-auto border-t border-sidebar-border p-3">
        <NavRow item={{ to: settingsPath(user?.role), label: 'Settings', icon: Settings }} />
        <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-border bg-muted/40 px-2.5 py-2">
          <Avatar name={identity} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-medium leading-tight text-foreground">{identity}</p>
            <p className="truncate text-[11px] leading-tight text-muted-foreground">{roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => logout.mutate()}
            aria-label="Sign out"
            title="Sign out"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-background lg:flex">
      {/*
        The sidebar is a full-height column, not a fixed overlay: its background
        stretches with the document while the navigation itself sticks to the
        viewport. A fixed element would only paint one viewport's worth, which
        leaves a bare strip on long pages (and in print or full-page captures).
      */}
      <div className="hidden w-[264px] shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        <aside className="sticky top-0 flex h-screen flex-col overflow-y-auto">{sidebar}</aside>
      </div>

      {/*
        The drawer is a real dialog: focus is trapped, Escape closes it and the
        page behind is inert. The hand-rolled overlay could be tabbed through.
      */}
      <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-foreground/45 backdrop-blur-[2px] data-[state=open]:animate-fade-in lg:hidden" />
          <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-sidebar-border bg-sidebar focus:outline-none data-[state=open]:animate-fade-in lg:hidden">
            <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
            <DialogPrimitive.Close className="absolute right-3 top-4 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <X className="h-4 w-4" />
              <span className="sr-only">Close</span>
            </DialogPrimitive.Close>
            {sidebar}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-border/70 bg-background/80 backdrop-blur-xl">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg border border-border bg-card p-2 text-foreground shadow-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-foreground">{currentSection}</p>
            </div>

            <ThemeToggle />

            <div className="hidden h-5 w-px bg-border sm:block" />

            <Link
              to={settingsPath(user?.role)}
              className="hidden items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-muted sm:flex"
            >
              <Avatar name={identity} size="sm" />
              <span className="max-w-[160px] truncate text-[13px] font-medium text-foreground">{identity}</span>
            </Link>
          </div>
        </header>

        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-10"
        >
          {children}
        </motion.main>
      </div>
    </div>
  );
};
