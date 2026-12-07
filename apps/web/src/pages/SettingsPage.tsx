import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Building2, ShieldAlert, Trash2 } from 'lucide-react';
import type { BannedEmail, InstituteSettings, TwoFactorSetting } from '@placenet/shared';
import { Alert, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, PasswordInput } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api';
import { meQueryKey, useCurrentUser } from '@/hooks/useAuth';

const roleLabel = (role: string): string => {
  if (role === 'STUDENT') return 'Student';
  if (role === 'RECRUITER') return 'Recruiter';
  if (role === 'PLACENET_ADMIN') return 'Platform administrator';
  return 'Institute administrator';
};

/** What happens, per account type. Shown before the password prompt. */
const deletionConsequences = (role: string): string[] => {
  if (role === 'RECRUITER') {
    return [
      'You are signed out everywhere, and your account and company profile are hidden immediately.',
      'Your hiring requests stay visible to the institutes you sent them to, but become read-only.',
      'Nothing is deleted for 14 days. Sign in before then and choose “Keep my account” to restore everything.',
      'After 14 days, your profile and personal data are deleted permanently.',
    ];
  }
  return [
    'You are signed out everywhere, and your institute, its students and its course catalogue are hidden immediately.',
    'Nothing is deleted for 14 days. Sign in before then and choose “Keep my account” to bring everything back.',
    'After 14 days, the institute, every student account under it and their data are deleted permanently.',
    'Recruiters keep the requests they sent you as read-only history.',
  ];
};

const Switch = ({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    disabled={disabled}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 ${
      checked ? 'bg-primary' : 'bg-input'
    }`}
  >
    <span
      className={`inline-block h-4 w-4 transform rounded-full bg-card shadow-sm transition-transform ${
        checked ? 'translate-x-6' : 'translate-x-1'
      }`}
    />
  </button>
);

export const SettingsPage = () => {
  const { user, isLoading } = useCurrentUser();
  const queryClient = useQueryClient();

  const [website, setWebsite] = useState<string | null>(null);
  const [contactEmail, setContactEmail] = useState<string | null>(null);
  const [contactPhone, setContactPhone] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const navigate = useNavigate();

  const isInstituteAdmin = user?.role === 'INSTITUTE_ADMIN';
  // Students sign in with a password only; the platform administrator may opt in.
  const canUseTwoFactor = Boolean(user && user.role !== 'STUDENT');

  const notifications = useQuery({
    queryKey: ['settings', 'notifications'],
    queryFn: () => api.get<{ emailNotifications: boolean }>('/settings/notifications'),
    enabled: Boolean(user),
  });

  const institute = useQuery({
    queryKey: ['institute', 'settings'],
    queryFn: () => api.get<InstituteSettings>('/institute/settings'),
    enabled: isInstituteAdmin,
  });

  const security = useQuery({
    queryKey: ['settings', 'security'],
    queryFn: () => api.get<TwoFactorSetting>('/settings/security'),
    enabled: canUseTwoFactor,
  });

  const toggleTwoFactor = useMutation({
    mutationFn: (enabled: boolean) =>
      api.patch<TwoFactorSetting>('/settings/security', { enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'security'] });
      queryClient.invalidateQueries({ queryKey: meQueryKey });
    },
  });

  const bans = useQuery({
    queryKey: ['institute', 'bans'],
    queryFn: () => api.get<{ items: BannedEmail[] }>('/institute/banned-emails').then((response) => response.items),
    enabled: isInstituteAdmin,
  });

  const unban = useMutation({
    mutationFn: (id: string) => api.delete(`/institute/banned-emails/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institute', 'bans'] }),
  });

  const toggleNotifications = useMutation({
    mutationFn: (enabled: boolean) => api.patch('/settings/notifications', { emailNotifications: enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'notifications'] });
      queryClient.invalidateQueries({ queryKey: meQueryKey });
    },
  });

  const saveInstitute = useMutation({
    mutationFn: () =>
      api.put('/institute/settings', {
        website: website ?? institute.data?.website ?? null,
        contactEmail: contactEmail ?? institute.data?.contactEmail ?? null,
        contactPhone: contactPhone ?? institute.data?.contactPhone ?? null,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institute', 'settings'] }),
  });

  const deleteAccount = useMutation({
    mutationFn: () => api.post('/settings/delete-account', { password: deletePassword, confirm: deleteConfirm }),
    onSuccess: () => {
      // The server already dropped every session; clear the cache so nothing
      // cached for this account survives in the browser.
      queryClient.clear();
      navigate('/login?deletion=scheduled', { replace: true });
    },
    onError: () => setDeletePassword(''),
  });

  if (isLoading || !user) return <LoadingState label="Loading settings" />;

  const enabled = notifications.data?.emailNotifications ?? true;
  const scoringLabel =
    institute.data?.scoreType === 'CGPA'
      ? `CGPA${institute.data.scoreScale ? ` out of ${institute.data.scoreScale}` : ''}`
      : 'Percentage';

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your account, notifications and workspace." />

      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center gap-4">
            <Avatar name={user.displayName} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold text-foreground">{user.displayName}</p>
              <p className="truncate text-[13px] text-muted-foreground">{user.email}</p>
            </div>
            <Badge variant="outline" className="ml-auto shrink-0">
              {roleLabel(user.role)}
            </Badge>
          </div>

          <dl className="divide-y divide-border/60 border-t border-border/60 pt-2 text-[13px]">
            {user.username ? (
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">Username</dt>
                <dd className="font-medium text-foreground">{user.username}</dd>
              </div>
            ) : null}
            {user.institute ? (
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">Institute</dt>
                <dd className="text-right font-medium text-foreground">
                  {user.institute.name}
                  <span className="block text-[12px] font-normal text-muted-foreground">{user.institute.aisheCode}</span>
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-muted-foreground">Email address</dt>
              <dd className="font-medium text-foreground">{user.email}</dd>
            </div>
          </dl>

          {user.role === 'RECRUITER' ? (
            <Link
              to="/recruiter/profile"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-foreground transition-colors hover:text-primary"
            >
              <Building2 className="h-3.5 w-3.5" />
              Company profile
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}

          {user.role === 'STUDENT' ? (
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              Your placement team manages this account. Contact them if you need it removed.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Email notifications</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[13px] font-medium text-foreground">Product emails</p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Hiring request updates, shortlist notifications and other helpful emails.
              </p>
            </div>
            <Switch
              checked={enabled}
              onChange={(next) => toggleNotifications.mutate(next)}
              disabled={toggleNotifications.isPending}
              label="Send product emails"
            />
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/40 px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Security emails are always sent</p>
            <p className="mt-1">Verification codes and password resets are never affected by this setting.</p>
          </div>

          {toggleNotifications.isError ? <Alert tone="error">{errorMessage(toggleNotifications.error)}</Alert> : null}
        </CardContent>
      </Card>

      {canUseTwoFactor ? (
        <Card>
          <CardHeader>
            <CardTitle>Two-factor authentication</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-[13px] font-medium text-foreground">Email me a code when I sign in</p>
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  After your password, we send a six-digit code to {user.email}. Without the code, nobody can finish
                  signing in — even with the right password.
                </p>
              </div>
              <Switch
                checked={security.data?.twoFactorEnabled ?? false}
                onChange={(next) => toggleTwoFactor.mutate(next)}
                disabled={toggleTwoFactor.isPending || security.isLoading || security.data?.available === false}
                label="Require an emailed code at sign-in"
              />
            </div>

            {security.data?.available === false ? (
              <Alert tone="warning">
                This server cannot send email, so a code could never reach you. Ask the platform administrator to
                configure mail before turning this on.
              </Alert>
            ) : null}

            {toggleTwoFactor.isError ? <Alert tone="error">{errorMessage(toggleTwoFactor.error)}</Alert> : null}
            {toggleTwoFactor.isSuccess ? (
              <Alert tone="success">
                {toggleTwoFactor.data.twoFactorEnabled
                  ? 'Two-factor authentication is on. Your next sign-in will ask for a code.'
                  : 'Two-factor authentication is off.'}
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {isInstituteAdmin ? (
        <Card>
          <CardHeader>
            <CardTitle>Institute details</CardTitle>
          </CardHeader>
          <CardContent>
            {institute.isLoading ? (
              <LoadingState label="Loading institute" />
            ) : institute.isError ? (
              <Alert tone="error">{errorMessage(institute.error)}</Alert>
            ) : (
              <form
                className="space-y-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  saveInstitute.mutate();
                }}
              >
                <div className="rounded-xl border border-border bg-muted/30 px-4 py-3">
                  <p className="text-[13px] font-medium text-foreground">{institute.data?.name}</p>
                  <p className="text-[12px] text-muted-foreground">
                    AISHE {institute.data?.aisheCode} · {institute.data?.district}, {institute.data?.state}
                  </p>
                  <p className="mt-1 text-[12px] text-muted-foreground">
                    Course scores are recorded as <span className="font-medium text-foreground">{scoringLabel}</span>.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Contact email" htmlFor="contactEmail">
                    <Input
                      id="contactEmail"
                      type="email"
                      defaultValue={institute.data?.contactEmail ?? ''}
                      onChange={(event) => setContactEmail(event.target.value)}
                    />
                  </Field>
                  <Field label="Contact phone" htmlFor="contactPhone">
                    <Input
                      id="contactPhone"
                      defaultValue={institute.data?.contactPhone ?? ''}
                      onChange={(event) => setContactPhone(event.target.value)}
                    />
                  </Field>
                </div>

                <Field label="Website" htmlFor="website">
                  <Input
                    id="website"
                    defaultValue={institute.data?.website ?? ''}
                    placeholder="https://"
                    onChange={(event) => setWebsite(event.target.value)}
                  />
                </Field>

                {saveInstitute.isError ? <Alert tone="error">{errorMessage(saveInstitute.error)}</Alert> : null}
                {saveInstitute.isSuccess ? <Alert tone="success">Saved.</Alert> : null}

                <Button type="submit" disabled={saveInstitute.isPending}>
                  {saveInstitute.isPending ? <Spinner /> : null}
                  Save changes
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      ) : null}

      {isInstituteAdmin ? (
        <Card>
          <CardHeader>
            <CardTitle>Blocked addresses</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Addresses you chose to block when rejecting a join request. Blocked addresses cannot join this institute.
              Unblock one here if you change your mind.
            </p>

            {unban.isError ? <Alert tone="error">{errorMessage(unban.error)}</Alert> : null}

            {bans.isLoading ? (
              <p className="text-[13px] text-muted-foreground">Loading…</p>
            ) : (bans.data ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-5 text-[13px] text-muted-foreground">
                No addresses are blocked.
              </p>
            ) : (
              <ul className="divide-y divide-border/60 rounded-xl border border-border">
                {(bans.data ?? []).map((ban) => (
                  <li key={ban.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-foreground">{ban.email}</p>
                      <p className="text-[12px] text-muted-foreground">
                        Blocked {new Date(ban.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => unban.mutate(ban.id)}
                      disabled={unban.isPending}
                    >
                      Unblock
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {user.role !== 'STUDENT' && user.role !== 'PLACENET_ADMIN' ? (
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle>Schedule deletion</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              This is reversible for 14 days. Here's what happens:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-muted-foreground">
              {deletionConsequences(user.role).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>

            <div className="rounded-xl border border-destructive/25 bg-destructive/[0.06] px-4 py-3 text-[12px] leading-relaxed text-destructive">
              You'll be signed out immediately. Nothing is deleted until the date in your email.
            </div>

            <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-4 w-4" />
              Schedule deletion
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {user.role === 'PLACENET_ADMIN' ? (
        <div className="flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3.5 text-[12px] leading-relaxed text-muted-foreground">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            The platform administrator account cannot be deleted. Change its password from the admin sign-in page using
            “Forgot password”, which emails a one-hour link.
          </p>
        </div>
      ) : null}

      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) {
            setDeletePassword('');
            setDeleteConfirm('');
            deleteAccount.reset();
          }
        }}
      >
        <DialogContent
          title="Schedule this account for deletion?"
          description="You'll be signed out now. You can cancel within 14 days by signing in again."
        >
          <div className="space-y-4">
            <Alert tone="warning" title="Nothing is deleted today">
              {user.role === 'INSTITUTE_ADMIN'
                ? 'Your institute, its students and its course catalogue are hidden right away. Sign in before the date in your email to bring everything back.'
                : 'Your account is hidden right away. Sign in before the date in your email to bring it back.'}
            </Alert>

            {deleteAccount.isError ? <Alert tone="error">{errorMessage(deleteAccount.error)}</Alert> : null}

            <Field label="Your password" htmlFor="deletePassword" required>
              <PasswordInput
                id="deletePassword"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
              />
            </Field>

            <Field
              label="Type DELETE to confirm"
              htmlFor="deleteConfirm"
              error={deleteConfirm.length > 0 && deleteConfirm !== 'DELETE' ? 'Type DELETE in capitals' : undefined}
              required
            >
              <Input
                id="deleteConfirm"
                value={deleteConfirm}
                onChange={(event) => setDeleteConfirm(event.target.value)}
                autoComplete="off"
              />
            </Field>

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleteAccount.isPending}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={deleteAccount.isPending || deletePassword.length === 0 || deleteConfirm !== 'DELETE'}
                onClick={() => deleteAccount.mutate()}
              >
                {deleteAccount.isPending ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}
                Confirm deletion
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
