import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Ban, ExternalLink, GraduationCap, ListChecks, Pencil, RotateCcw, Sparkle, Trash2 } from 'lucide-react';
import type { DeletionScheduleResult, EducationRecord, InstituteStudentDetail } from '@placenet/shared';
import { DELETION_GRACE_DAYS } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { DeletedNotice } from '@/components/shared/DeletedNotice';
import { Alert, EmptyState, ErrorState, LoadingState, Spinner } from '@/components/ui/feedback';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, PasswordInput, Textarea } from '@/components/ui/form';
import { Segmented } from '@/components/ui/segmented';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { formatDate, formatDateTime, scoreText, statusLabel, statusTone } from '@/lib/utils';

/** The ongoing course is where the backlog count and course score live. */
const ongoingRecord = (education: EducationRecord[]) => education.find((item) => item.level === 'ONGOING') ?? null;

const levelLabel: Record<string, string> = {
  CLASS_10: 'Class 10',
  CLASS_12: 'Class 12',
  ONGOING: 'Course',
  MINOR: 'Minor course',
};

export const InstituteStudentDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [removeOpen, setRemoveOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [editRollOpen, setEditRollOpen] = useState(false);
  const [rollDraft, setRollDraft] = useState('');
  const [blacklistOpen, setBlacklistOpen] = useState(false);
  const [blacklistMode, setBlacklistMode] = useState<'days' | 'until'>('days');
  const [blacklistDays, setBlacklistDays] = useState('30');
  const [blacklistUntil, setBlacklistUntil] = useState('');
  const [blacklistNotify, setBlacklistNotify] = useState(true);
  const [blacklistReason, setBlacklistReason] = useState('');

  const detail = useQuery({
    queryKey: ['institute', 'student', id],
    queryFn: () => api.get<InstituteStudentDetail>(`/institute/students/${id}`),
  });

  const restore = useMutation({
    mutationFn: () => api.post(`/institute/students/${id}/restore`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['institute'] }),
  });

  const updateRoll = useMutation({
    mutationFn: () => api.patch(`/institute/students/${id}`, { rollNumber: rollDraft.trim() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['institute'] });
      setEditRollOpen(false);
    },
  });

  const saveBlacklist = useMutation({
    mutationFn: () =>
      api.post<InstituteStudentDetail>(`/institute/students/${id}/blacklist`, {
        days: blacklistMode === 'days' ? Number(blacklistDays) : null,
        until: blacklistMode === 'until' ? blacklistUntil : null,
        notify: blacklistNotify,
        reason: blacklistReason.trim() === '' ? null : blacklistReason.trim(),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['institute', 'student', id], data);
      queryClient.invalidateQueries({ queryKey: ['institute'] });
      setBlacklistOpen(false);
      setBlacklistReason('');
    },
  });

  const liftBlacklist = useMutation({
    mutationFn: () => api.delete<InstituteStudentDetail>(`/institute/students/${id}/blacklist`),
    onSuccess: (data) => {
      queryClient.setQueryData(['institute', 'student', id], data);
      queryClient.invalidateQueries({ queryKey: ['institute'] });
    },
  });

  const remove = useMutation({
    mutationFn: () =>
      api.post<DeletionScheduleResult>(`/institute/students/${id}/schedule-deletion`, { password, confirm }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['institute'] });
      setRemoveOpen(false);
      setPassword('');
      setConfirm('');
    },
    onError: () => setPassword(''),
  });

  if (detail.isLoading) return <LoadingState label="Loading student" />;
  if (detail.isError) return <ErrorState message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />;

  const data = detail.data as InstituteStudentDetail;
  const profile = data.profile;
  const links = [
    { label: 'LinkedIn', href: profile.linkedin },
    { label: 'GitHub', href: profile.github },
    { label: 'Portfolio', href: profile.portfolio },
  ].filter((link): link is { label: string; href: string } => Boolean(link.href));

  if (data.pendingDeletion) {
    return (
      <div className="space-y-6">
        <Link
          to="/institute/students"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All students
        </Link>

        <div className="flex items-center gap-4">
          <Avatar name={profile.fullName} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.02em]">{profile.fullName}</h1>
            <p className="truncate text-[13px] text-muted-foreground">
              {profile.rollNumber} · {profile.email}
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Scheduled for removal</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 rounded-xl border border-border/70 bg-muted/30 px-4 py-3 text-[13px] sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Joined</p>
                <p className="mt-0.5 font-medium text-foreground">{formatDate(profile.createdAt)}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                  Scheduled for removal
                </p>
                <p className="mt-0.5 font-medium text-foreground">
                  {data.deletionScheduledAt
                    ? new Date(data.deletionScheduledAt).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })
                    : 'a date we could not read'}
                </p>
              </div>
            </div>

            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Their profile is hidden from recruiters while scheduled, and signing in shows them this same notice.
            </p>
            {data.deletionRequestedByName ? (
              <p className="text-[12px] text-muted-foreground">
                Scheduled by {data.deletionRequestedByName}
                {data.deletionRequestedAt ? ` on ${formatDate(data.deletionRequestedAt)}` : ''}.
              </p>
            ) : null}
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Nothing has been deleted yet. Keep the account and everything comes back immediately.
            </p>

            {restore.isError ? <Alert tone="error">{errorMessage(restore.error)}</Alert> : null}

            <Button onClick={() => restore.mutate()} disabled={restore.isPending}>
              {restore.isPending ? <Spinner /> : <RotateCcw className="h-4 w-4" />}
              Keep this student
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/institute/students"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All students
      </Link>

      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={profile.fullName} size="lg" />
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.02em]">{profile.fullName}</h1>
            <p className="truncate text-[13px] text-muted-foreground">
              {profile.email}
              {profile.phone ? ` · ${profile.phone}` : ''}
            </p>
            <p className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
              <span className="text-[13px] text-foreground">{profile.rollNumber}</span>
              <button
                type="button"
                onClick={() => {
                  setRollDraft(profile.rollNumber);
                  setEditRollOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {profile.resumeUrl ? (
            <a
              href={profile.resumeUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-input bg-card px-3 text-[13px] font-medium text-foreground shadow-xs transition-colors hover:bg-accent"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Resume
            </a>
          ) : null}
          <Badge variant="outline">Joined {formatDate(profile.createdAt)}</Badge>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <p className="text-[13px] font-medium text-muted-foreground">Profile strength</p>
          <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
            {data.completion.percent}%
          </p>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${data.completion.percent}%` }} />
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <p className="text-[13px] font-medium text-muted-foreground">Active backlogs</p>
          <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
            {ongoingRecord(profile.education)?.activeBacklogs ?? '—'}
          </p>
          <p className="mt-3 text-[12px] text-muted-foreground">
            {ongoingRecord(profile.education)?.activeBacklogs === null || ongoingRecord(profile.education)?.activeBacklogs === undefined
              ? 'Not reported'
              : 'As reported by the student'}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <p className="text-[13px] font-medium text-muted-foreground">Skills</p>
          <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{profile.skills.length}</p>
          <p className="mt-3 flex items-center gap-1 text-[12px] text-muted-foreground">
            <Sparkle className="h-3 w-3" />
            from the global catalogue
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <p className="text-[13px] font-medium text-muted-foreground">Shortlists</p>
          <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{data.shortlistCount}</p>
          <p className="mt-3 flex items-center gap-1 text-[12px] text-muted-foreground">
            <ListChecks className="h-3 w-3" />
            times shortlisted
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <Card>
          <CardHeader>
            <CardTitle>Education</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {profile.education.length === 0 ? (
              <div className="p-6">
                <EmptyState icon={<GraduationCap className="h-5 w-5" />} title="No academic details yet" />
              </div>
            ) : (
              <TableWrap className="rounded-t-none rounded-b-2xl border-0 shadow-none">
                <Table>
                  <THead>
                    <TR>
                      <TH>Level</TH>
                      <TH>Board / stream</TH>
                      <TH>Course</TH>
                      <TH>Year</TH>
                      <TH>Score</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {profile.education.map((record) => (
                      <TR key={record.id}>
                        <TD className="font-medium">{levelLabel[record.level] ?? record.level}</TD>
                        <TD>{record.board ?? record.stream ?? '—'}</TD>
                        <TD>{record.courseName ?? record.stream ?? '—'}</TD>
                        <TD className="tabular-nums">{record.passingYear ?? '—'}</TD>
                        <TD className="tabular-nums">{scoreText(record.scoreType, record.scoreValue, record.scoreScale)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Contact</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[13px]">
              <p className="text-muted-foreground">
                {[profile.city, profile.state].filter(Boolean).join(', ') || 'Location not added'}
              </p>
              {links.length === 0 ? (
                <p className="text-muted-foreground">No links added</p>
              ) : (
                links.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="block font-medium text-foreground hover:text-primary"
                  >
                    {link.label}
                  </a>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Skills</CardTitle>
            </CardHeader>
            <CardContent>
              {profile.skills.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">No skills selected</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {profile.skills.map((skill) => (
                    <Badge key={skill.id} variant="info">
                      {skill.name}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent shortlist history</CardTitle>
          <p className="text-[13px] text-muted-foreground">
            The latest requests this student was put forward for. Older ones stay in the request itself.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {data.shortlistHistory.length === 0 ? (
            <div className="p-6">
              <EmptyState title="Not shortlisted yet" description="This student hasn't been included in a shortlist so far." />
            </div>
          ) : (
            <TableWrap className="rounded-t-none rounded-b-2xl border-0 shadow-none">
              <Table>
                <THead>
                  <TR>
                    <TH>Recruiter</TH>
                    <TH>Request</TH>
                    <TH>Status</TH>
                    <TH>Shortlisted</TH>
                    <TH>Sent</TH>
                    <TH>Shortlist</TH>
                  </TR>
                </THead>
                <TBody>
                  {data.shortlistHistory.map((entry) => (
                    <TR key={`${entry.requestId}-${entry.shortlistedAt ?? ''}`}>
                      <TD className="font-medium">{entry.recruiterName ?? <DeletedNotice kind="RECRUITER" />}</TD>
                      <TD>
                        <p>{entry.requestTitle}</p>
                      </TD>
                      <TD>
                        <Badge variant={statusTone(entry.status)}>{statusLabel(entry.status)}</Badge>
                      </TD>
                      <TD className="text-muted-foreground">{formatDateTime(entry.shortlistedAt)}</TD>
                      <TD className="text-muted-foreground">{formatDateTime(entry.dispatchedAt)}</TD>
                      <TD className="text-muted-foreground">
                        {entry.status === 'DISPATCHED' ? 'Sent to student' : 'Selected only'}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      <Card className={profile.blacklist ? 'border-warning/40' : undefined}>
        <CardHeader>
          <CardTitle>Blacklist</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {profile.blacklist ? (
            <>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Shortlisting is paused until{' '}
                <span className="font-medium text-foreground">
                  {new Date(profile.blacklist.until).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                    timeZone: 'UTC',
                  })}
                </span>
                . This student is not eligible for any shortlist, whatever their academic record.
              </p>
              {profile.blacklist.reason ? (
                <p className="rounded-xl border border-border/70 bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
                  {profile.blacklist.reason}
                </p>
              ) : null}
              {liftBlacklist.isError ? <Alert tone="error">{errorMessage(liftBlacklist.error)}</Alert> : null}
              <Button variant="outline" onClick={() => liftBlacklist.mutate()} disabled={liftBlacklist.isPending}>
                {liftBlacklist.isPending ? <Spinner /> : <Ban className="h-4 w-4" />}
                Lift blacklist
              </Button>
            </>
          ) : (
            <>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Bar this student from every shortlist for a period. Their account keeps working; only their
                eligibility changes.
              </p>
              <Button variant="outline" onClick={() => setBlacklistOpen(true)}>
                <Ban className="h-4 w-4" />
                Blacklist student
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle>Remove student</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            The student is hidden and signed out immediately, and told the date. Nothing is deleted for{' '}
            {DELETION_GRACE_DAYS} days, and you can keep them from this page at any time before then.
          </p>
          <Button variant="destructive" onClick={() => setRemoveOpen(true)}>
            <Trash2 className="h-4 w-4" />
            Remove student
          </Button>
        </CardContent>
      </Card>

      <Dialog
        open={editRollOpen}
        onOpenChange={(open) => {
          setEditRollOpen(open);
          if (!open) updateRoll.reset();
        }}
      >
        <DialogContent title="Edit registration number" description="Only your institute can change this.">
          <div className="space-y-4">
            {updateRoll.isError ? <Alert tone="error">{errorMessage(updateRoll.error)}</Alert> : null}

            <Field label="Registration number" htmlFor="editRollNumber" required>
              <Input
                id="editRollNumber"
                value={rollDraft}
                onChange={(event) => setRollDraft(event.target.value)}
                autoComplete="off"
                autoFocus
              />
            </Field>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditRollOpen(false)} disabled={updateRoll.isPending}>
                Cancel
              </Button>
              <Button
                onClick={() => updateRoll.mutate()}
                disabled={updateRoll.isPending || rollDraft.trim().length === 0}
              >
                {updateRoll.isPending ? <Spinner /> : null}
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={removeOpen}
        onOpenChange={(open) => {
          setRemoveOpen(open);
          if (!open) {
            setPassword('');
            setConfirm('');
            remove.reset();
          }
        }}
      >
        <DialogContent
          title="Remove this student?"
          description={`They are hidden and signed out now. Nothing is deleted for ${DELETION_GRACE_DAYS} days.`}
        >
          <div className="space-y-4">
            <Alert tone="warning" title="This is reversible">
              The student is emailed the date. You can restore them from this page until then.
            </Alert>

            {remove.isError ? <Alert tone="error">{errorMessage(remove.error)}</Alert> : null}

            <Field label="Your password" htmlFor="removePassword" required>
              <PasswordInput
                id="removePassword"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>

            <Field
              label="Type DELETE to confirm"
              htmlFor="removeConfirm"
              error={confirm.length > 0 && confirm !== 'DELETE' ? 'Type DELETE in capitals' : undefined}
              required
            >
              <Input
                id="removeConfirm"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="off"
              />
            </Field>

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setRemoveOpen(false)} disabled={remove.isPending}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={remove.isPending || password.length === 0 || confirm !== 'DELETE'}
                onClick={() => remove.mutate()}
              >
                {remove.isPending ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}
                Remove student
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={blacklistOpen}
        onOpenChange={(open) => {
          setBlacklistOpen(open);
          if (!open) saveBlacklist.reset();
        }}
      >
        <DialogContent
          title="Blacklist this student?"
          description="They stay signed in, but cannot be shortlisted until the date you choose."
        >
          <div className="space-y-4">
            {saveBlacklist.isError ? <Alert tone="error">{errorMessage(saveBlacklist.error)}</Alert> : null}

            <Segmented
              value={blacklistMode}
              options={[
                { value: 'days', label: 'Number of days' },
                { value: 'until', label: 'Until a date' },
              ]}
              onChange={setBlacklistMode}
              size="sm"
            />

            {blacklistMode === 'days' ? (
              <Field label="Days" htmlFor="blacklistDays" hint="Between 1 and 3650." required>
                <Input
                  id="blacklistDays"
                  value={blacklistDays}
                  onChange={(event) => setBlacklistDays(event.target.value.replace(/\D/g, '').slice(0, 4))}
                  inputMode="numeric"
                />
              </Field>
            ) : (
              <Field label="Ends on" htmlFor="blacklistUntil" required>
                <Input
                  id="blacklistUntil"
                  type="date"
                  value={blacklistUntil}
                  min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)}
                  onChange={(event) => setBlacklistUntil(event.target.value)}
                />
              </Field>
            )}

            <label htmlFor="blacklistNotify" className="flex cursor-pointer items-start gap-2.5 text-[13px] text-muted-foreground">
              <input
                id="blacklistNotify"
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded-[5px] border-input accent-primary"
                checked={blacklistNotify}
                onChange={(event) => setBlacklistNotify(event.target.checked)}
              />
              <span>
                <span className="block font-medium text-foreground">Inform the student</span>
                Email them the end date and, if you write one, the note below.
              </span>
            </label>

            {blacklistNotify ? (
              <Field
                label="Note for the student"
                htmlFor="blacklistReason"
                hint="Optional. Included in the email."
              >
                <Textarea
                  id="blacklistReason"
                  rows={3}
                  maxLength={1000}
                  value={blacklistReason}
                  onChange={(event) => setBlacklistReason(event.target.value)}
                />
              </Field>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setBlacklistOpen(false)} disabled={saveBlacklist.isPending}>
                Cancel
              </Button>
              <Button
                onClick={() => saveBlacklist.mutate()}
                disabled={
                  saveBlacklist.isPending ||
                  (blacklistMode === 'days' && !(Number(blacklistDays) >= 1 && Number(blacklistDays) <= 3650)) ||
                  (blacklistMode === 'until' && blacklistUntil === '')
                }
              >
                {saveBlacklist.isPending ? <Spinner /> : <Ban className="h-3.5 w-3.5" />}
                Blacklist
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
