import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronDown, Download, Search, Send, Users, X } from 'lucide-react';
import { DELETED_ACCOUNT_NOTICE } from '@placenet/shared';
import type { CandidateEvaluation, CandidateListResult, EligibilityCheck, ShortlistEntry } from '@placenet/shared';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useCourseCatalogue, useSkillCatalogue } from '@/hooks/useStudent';
import { Alert, EmptyState, ErrorState, LoadingState, Spinner } from '@/components/ui/feedback';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { CriteriaSummary } from '@/components/shared/CriteriaSummary';
import { cn, formatMonths, scoreText } from '@/lib/utils';

const checkTone = (status: EligibilityCheck['status']): string => {
  if (status === 'PASS') return 'text-success';
  if (status === 'FAIL') return 'text-destructive';
  if (status === 'MISSING') return 'text-warning';
  return 'text-muted-foreground';
};

const checkLabel = (status: EligibilityCheck['status']): string =>
  ({ PASS: 'Met', FAIL: 'Not met', MISSING: 'Unverified', SKIPPED: 'Not required' })[status];

export const InstituteRoleCandidatesPage = () => {
  const { roleId } = useParams<{ roleId: string }>();
  const queryClient = useQueryClient();
  const skills = useSkillCatalogue();
  const courses = useCourseCatalogue();

  const [eligibleOnly, setEligibleOnly] = useState(true);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [message, setMessage] = useState('');

  const candidates = useQuery({
    queryKey: ['institute', 'candidates', roleId, eligibleOnly, query, page],
    queryFn: () => {
      const params = new URLSearchParams({
        eligibleOnly: eligibleOnly ? 'true' : 'false',
        q: query,
        page: String(page),
        pageSize: '50',
      });
      return api.get<CandidateListResult>(`/institute/roles/${roleId}/candidates?${params.toString()}`);
    },
  });

  const shortlist = useQuery({
    queryKey: ['institute', 'shortlist', roleId],
    queryFn: () => api.get<{ items: ShortlistEntry[] }>(`/institute/roles/${roleId}/shortlist`).then((response) => response.items),
  });

  // Deleted students stay in the saved shortlist for the record, but they can no
  // longer be selected or notified.
  const deletedShortlisted = (shortlist.data ?? []).filter((entry) => entry.deleted);

  useEffect(() => {
    if (!shortlist.data) return;
    setSelected(shortlist.data.filter((entry) => !entry.deleted).map((entry) => entry.studentId));
  }, [shortlist.data]);

  const saveShortlist = useMutation({
    mutationFn: () => api.put<{ count: number }>(`/institute/roles/${roleId}/shortlist`, { studentIds: selected }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['institute'] });
    },
  });

  const dispatch = useMutation({
    mutationFn: () => api.post<{ dispatched: number }>(`/institute/roles/${roleId}/dispatch`, { studentIds: selected, message: message.trim() || null }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['institute'] });
      setDispatchOpen(false);
      setMessage('');
    },
  });

  const data = candidates.data;

  const ineligibleSelected = useMemo(() => {
    if (!data) return [];
    const byId = new Map(data.candidates.map((candidate) => [candidate.studentId, candidate]));
    return selected
      .map((id) => byId.get(id))
      .filter((candidate): candidate is CandidateEvaluation => Boolean(candidate) && candidate?.eligible === false);
  }, [data, selected]);

  if (candidates.isLoading) return <LoadingState label="Checking eligibility" />;
  if (candidates.isError) return <ErrorState message={errorMessage(candidates.error)} onRetry={() => candidates.refetch()} />;
  if (!data) return <ErrorState message="We couldn't load these students" onRetry={() => candidates.refetch()} />;

  const totalMatches = eligibleOnly ? data.eligibleCount : data.totalStudents;
  const totalPages = Math.max(1, Math.ceil(totalMatches / data.pageSize));

  const dispatched = data.role.shortlistStatus === 'DISPATCHED';
  const locked = dispatched || data.recruiterDeleted;
  const requestApproved = data.request.status === 'APPROVED';

  const toggle = (studentId: string) => {
    setSelected((current) => (current.includes(studentId) ? current.filter((id) => id !== studentId) : [...current, studentId]));
  };

  // "Select all" works on the students this page can actually send: the
  // eligible ones. Ineligible students are never added silently.
  const selectableOnPage = data.candidates.filter((candidate) => candidate.eligible).map((candidate) => candidate.studentId);
  const pageAllSelected = selectableOnPage.length > 0 && selectableOnPage.every((id) => selected.includes(id));
  const togglePage = (checked: boolean) => {
    setSelected((current) =>
      checked ? [...new Set([...current, ...selectableOnPage])] : current.filter((id) => !selectableOnPage.includes(id)),
    );
  };
  const shortlistedIds = (shortlist.data ?? []).filter((entry) => !entry.deleted).map((entry) => entry.studentId);

  const dispatchError = dispatch.error instanceof ApiError ? dispatch.error : null;
  const ineligibleFromServer =
    (dispatchError?.details as { ineligible?: { studentId: string; fullName: string; reasons: string[] }[] } | undefined)?.ineligible ?? [];

  return (
    <div className="space-y-6">
      <Link
        to={`/institute/requests/${data.request.id}`}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to request
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] sm:text-[26px]">{data.role.title}</h1>
          <p className="text-[13px] text-muted-foreground">
            {data.recruiter.name ?? 'Recruiter'} · {data.request.title}
          </p>
        </div>
        <Badge variant={dispatched ? 'success' : 'outline'}>{dispatched ? 'Shortlist sent' : 'Shortlist in progress'}</Badge>
      </div>

      {!requestApproved ? (
        <Alert tone="warning" title="Still in review">
          Shortlisting opens as soon as this request is approved.
        </Alert>
      ) : null}

      {deletedShortlisted.length > 0 ? (
        <Alert tone="info" title="Some students have left">
          {deletedShortlisted.length} {deletedShortlisted.length === 1 ? 'student' : 'students'} in this shortlist{' '}
          {deletedShortlisted.length === 1 ? 'has' : 'have'} deleted their account. They stay on record but can't be selected
          or notified. {DELETED_ACCOUNT_NOTICE.STUDENT}
        </Alert>
      ) : null}

      {data.recruiterDeleted ? (
        <Alert tone="info" title="Kept for your records">
          {DELETED_ACCOUNT_NOTICE.RECRUITER} You can review this shortlist, but it can no longer be changed or sent.
        </Alert>
      ) : null}

      {dispatched ? (
        <Alert tone="success" title="This shortlist has been sent">
          Notifications went out for this role, so the list is now locked.
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Evaluated', value: data.totalStudents },
          { label: 'Eligible', value: data.eligibleCount },
          { label: 'Selected', value: selected.length },
          { label: 'On the list', value: data.shortlistCount },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <p className="text-[13px] font-medium text-muted-foreground">{stat.label}</p>
            <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
        <Card>
          <CardHeader>
            <CardTitle>Criteria</CardTitle>
          </CardHeader>
          <CardContent>
            <CriteriaSummary criteria={data.role.criteria} skills={skills.data ?? []} courses={courses.data ?? []} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Students</CardTitle>
              <p className="text-[13px] text-muted-foreground">Open a student to see how each criterion was checked.</p>
            </div>
            <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[13px] text-foreground">
              <Checkbox
                checked={eligibleOnly}
                onChange={(event) => {
                  setEligibleOnly(event.target.checked);
                  setPage(1);
                }}
              />
              Eligible only
            </label>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                setQuery(search.trim());
                setPage(1);
              }}
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by name, roll number or email"
                  className="pl-9"
                />
              </div>
              <Button type="submit" variant="outline">
                Search
              </Button>
            </form>

            {data.truncated ? (
              <Alert tone="info" title={`Showing the first ${data.evaluationLimit.toLocaleString()} matches`}>
                This institute has more students than one search can evaluate. Narrow the list with the search box.
              </Alert>
            ) : null}

            {data.candidates.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-[13px] text-foreground">
                  <Checkbox
                    checked={pageAllSelected}
                    onChange={(event) => togglePage(event.target.checked)}
                    disabled={locked || !requestApproved || selectableOnPage.length === 0}
                  />
                  Select all {selectableOnPage.length} eligible on this page
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {shortlistedIds.length > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={locked || !requestApproved}
                      onClick={() => setSelected([...new Set([...selected, ...shortlistedIds])])}
                    >
                      Select all {shortlistedIds.length} shortlisted
                    </Button>
                  ) : null}
                  {selected.length > 0 ? (
                    <Button variant="ghost" size="sm" onClick={() => setSelected([])}>
                      Clear
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {data.candidates.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title={
                  page > 1
                    ? 'Nothing on this page'
                    : eligibleOnly
                      ? 'No one meets these criteria yet'
                      : 'No students have joined yet'
                }
                description={
                  page > 1
                    ? 'The list is shorter than it was. Go back to the first page.'
                    : eligibleOnly
                      ? 'Switch off “Eligible only” to see where each student falls short.'
                      : 'Students appear here once they register and complete their profile.'
                }
                action={
                  page > 1 ? (
                    <Button variant="outline" size="sm" onClick={() => setPage(1)}>
                      Back to page 1
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border">
                {data.candidates.map((candidate) => {
                  const isSelected = selected.includes(candidate.studentId);
                  const isOpen = expanded === candidate.studentId;
                  return (
                    <div
                      key={candidate.studentId}
                      className={cn(
                        'p-4 transition-colors',
                        isSelected ? 'bg-accent/40' : 'bg-card hover:bg-muted/30',
                      )}
                    >
                      <div className="flex flex-wrap items-start gap-3">
                        <Checkbox
                          checked={isSelected}
                          onChange={() => toggle(candidate.studentId)}
                          disabled={locked || !requestApproved}
                          aria-label={`Select ${candidate.fullName}`}
                          className="mt-1"
                        />
                        <Avatar name={candidate.fullName} size="sm" className="mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[13px] font-semibold text-foreground">{candidate.fullName}</p>
                            {candidate.eligible ? (
                              <Badge variant="success">
                                <Check className="h-3 w-3" strokeWidth={3} />
                                Eligible
                              </Badge>
                            ) : (
                              <Badge variant="destructive">
                                <X className="h-3 w-3" strokeWidth={3} />
                                Not eligible
                              </Badge>
                            )}
                            {candidate.shortlistStatus ? (
                              <Badge variant={candidate.shortlistStatus === 'DISPATCHED' ? 'info' : 'secondary'}>
                                {candidate.shortlistStatus === 'DISPATCHED' ? 'Notified' : 'On the list'}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-[12px] text-muted-foreground">{candidate.email}</p>
                          <p className="mt-1.5 text-[12px] text-foreground">
                            {candidate.ongoing
                              ? `${candidate.ongoing.courseName ?? 'Course not set'} · ${scoreText(
                                  candidate.ongoing.scoreType,
                                  candidate.ongoing.scoreValue,
                                  candidate.ongoing.scoreScale,
                                )} · ${candidate.ongoing.passingYear ?? '—'}`
                              : 'Academic details not added'}
                          </p>
                          <p className="text-[12px] text-muted-foreground">
                            Backlogs {candidate.ongoing?.activeBacklogs === null || candidate.ongoing?.activeBacklogs === undefined ? '—' : candidate.ongoing.activeBacklogs} · Experience{' '}
                            {formatMonths(candidate.experienceMonths)} · {candidate.skills.length}{' '}
                            {candidate.skills.length === 1 ? 'skill' : 'skills'}
                          </p>
                          {candidate.missingSkills.length > 0 ? (
                            <p className="mt-1 text-[12px] text-destructive">Missing: {candidate.missingSkills.join(', ')}</p>
                          ) : null}
                          {candidate.matchedSkills.length > 0 ? (
                            <p className="text-[12px] text-success">Matched: {candidate.matchedSkills.join(', ')}</p>
                          ) : null}
                        </div>
                        <Button variant="ghost" size="sm" onClick={() => setExpanded(isOpen ? null : candidate.studentId)}>
                          {isOpen ? 'Hide' : 'Details'}
                          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', isOpen ? 'rotate-180' : '')} />
                        </Button>
                      </div>

                      {isOpen ? (
                        <div className="mt-3 space-y-2 rounded-lg border border-border bg-muted/40 p-3">
                          {candidate.checks.map((check) => (
                            <div key={check.key} className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                              <p className="text-[12px] font-medium text-foreground">
                                {check.label}
                                <span className="ml-2 font-normal text-muted-foreground">{check.requirement}</span>
                              </p>
                              <p className={cn('text-[12px] font-medium', checkTone(check.status))}>
                                {checkLabel(check.status)} · {check.observed}
                              </p>
                            </div>
                          ))}
                          {candidate.reasons.length > 0 ? (
                            <ul className="mt-2 list-disc space-y-1 pl-4 text-[12px] text-destructive">
                              {candidate.reasons.map((reason) => (
                                <li key={reason}>{reason}</li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {ineligibleSelected.length > 0 ? (
              <Alert tone="warning" title="Some selected students don't meet the criteria">
                <ul className="list-disc space-y-0.5 pl-4">
                  {ineligibleSelected.map((candidate) => (
                    <li key={candidate.studentId}>
                      {candidate.fullName} — {candidate.reasons[0] ?? 'Does not meet the criteria'}
                    </li>
                  ))}
                </ul>
                We check eligibility again before sending, so remove them to continue.
              </Alert>
            ) : null}

            {saveShortlist.isError ? <Alert tone="error">{errorMessage(saveShortlist.error)}</Alert> : null}
            {/* Once the dispatch succeeds the "nothing has been sent yet" note is
                no longer true, so it is dropped instead of stacking under it. */}
            {saveShortlist.isSuccess && !dispatch.isSuccess ? (
              <Alert tone="success">Saved. Nothing has been sent to students yet.</Alert>
            ) : null}
            {dispatch.isError ? <Alert tone="error">{errorMessage(dispatch.error)}</Alert> : null}
            {dispatch.isSuccess ? <Alert tone="success">Notifications sent to the selected students.</Alert> : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] text-muted-foreground">
                Page {data.page} of {totalPages} · {totalMatches} {totalMatches === 1 ? 'student' : 'students'}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.page >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
              <p className="text-[12px] text-muted-foreground">Saving keeps the list private. Sending notifies students.</p>
              <div className="flex gap-2">
                <a
                  href={`/api/institute/roles/${roleId}/shortlist/export`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-input bg-card px-3 text-[13px] font-medium text-foreground shadow-xs transition-colors hover:bg-accent"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export
                </a>
                <Button
                  variant="outline"
                  disabled={locked || !requestApproved || saveShortlist.isPending}
                  onClick={() => saveShortlist.mutate()}
                >
                  {saveShortlist.isPending ? <Spinner /> : null}
                  Save
                </Button>
                <Button
                  disabled={locked || !requestApproved || selected.length === 0 || ineligibleSelected.length > 0}
                  onClick={() => setDispatchOpen(true)}
                >
                  <Send className="h-3.5 w-3.5" />
                  Send shortlist
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={dispatchOpen} onOpenChange={setDispatchOpen}>
        <DialogContent
          title="Send this shortlist?"
          description="Each selected student gets a notification. This can't be undone."
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-muted/40 p-4 text-[13px]">
              <p className="font-medium text-foreground">
                {selected.length} {selected.length === 1 ? 'student' : 'students'} will be notified for {data.role.title}
              </p>
              <p className="mt-1 text-muted-foreground">We check eligibility one more time before sending.</p>
            </div>

            <Field label="Add a note" htmlFor="dispatchMessage" hint="Optional — included in the notification">
              <Textarea id="dispatchMessage" rows={3} value={message} onChange={(event) => setMessage(event.target.value)} />
            </Field>

            {ineligibleFromServer.length > 0 ? (
              <Alert tone="error" title="Some students are no longer eligible">
                <ul className="list-disc space-y-0.5 pl-4">
                  {ineligibleFromServer.map((item) => (
                    <li key={item.studentId}>
                      {item.fullName} — {item.reasons[0] ?? 'no longer eligible'}
                    </li>
                  ))}
                </ul>
              </Alert>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDispatchOpen(false)}>
                Cancel
              </Button>
              <Button disabled={dispatch.isPending} onClick={() => dispatch.mutate()}>
                {dispatch.isPending ? <Spinner /> : <Send className="h-3.5 w-3.5" />}
                Send shortlist
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
