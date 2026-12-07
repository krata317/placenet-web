import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Search, Send } from 'lucide-react';
import type { ShortlistPage } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Alert, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/form';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { cn, formatDate, scoreText, statusLabel, statusTone } from '@/lib/utils';

type SortKey = 'roll' | 'name' | 'score';

const sorters: Record<SortKey, (a: ShortlistPage['candidates'][number], b: ShortlistPage['candidates'][number]) => number> = {
  roll: (a, b) => a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true }),
  name: (a, b) => a.fullName.localeCompare(b.fullName),
  score: (a, b) => (b.ongoing?.scoreValue ?? -1) - (a.ongoing?.scoreValue ?? -1),
};

export const InstituteShortlistPage = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('roll');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dispatching, setDispatching] = useState(false);
  const [message, setMessage] = useState('');

  const page = useQuery({
    queryKey: ['institute', 'shortlist', id],
    queryFn: () => api.get<ShortlistPage>(`/institute/requests/${id}/shortlist`),
    enabled: Boolean(id),
  });

  const dispatch = useMutation({
    mutationFn: () =>
      api.post(`/institute/requests/${id}/shortlist/dispatch`, {
        studentIds: [...selected],
        message: message.trim() === '' ? null : message.trim(),
      }),
    onSuccess: () => {
      setDispatching(false);
      setMessage('');
      setSelected(new Set());
      void queryClient.invalidateQueries({ queryKey: ['institute'] });
    },
  });

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const list = (page.data?.candidates ?? []).filter(
      (candidate) =>
        needle === '' ||
        candidate.fullName.toLowerCase().includes(needle) ||
        candidate.rollNumber.toLowerCase().includes(needle) ||
        candidate.email.toLowerCase().includes(needle),
    );
    return [...list].sort((a, b) => Number(b.eligible) - Number(a.eligible) || sorters[sort](a, b));
  }, [page.data, search, sort]);

  const eligible = rows.filter((candidate) => candidate.eligible);
  const allEligibleSelected = eligible.length > 0 && eligible.every((candidate) => selected.has(candidate.studentId));

  const toggle = (studentId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  if (page.isLoading) return <LoadingState label="Evaluating students" />;
  if (page.isError) return <ErrorState message={errorMessage(page.error)} onRetry={() => page.refetch()} />;
  if (!page.data) return null;

  const { request } = page.data;
  const scoreSystem = request.criteria.courseScoreType;

  return (
    <div className="space-y-6">
      <Link
        to="/institute/requests"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All requests
      </Link>

      <PageHeader
        title={`Shortlist · ${request.title}`}
        description={`${request.recruiterName ?? 'Recruiter'} · ${page.data.eligibleCount} of ${page.data.totalStudents} students meet the academic criteria`}
        actions={<Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>}
      />

      {request.dispatchedAt ? (
        <Alert tone="success" title="Shortlist sent">
          Sent on {formatDate(request.dispatchedAt)} to {page.data.dispatchedCount} student
          {page.data.dispatchedCount === 1 ? '' : 's'}. You can add more students and send again; the ones already
          notified keep their access to the conversation.
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, roll number or email"
              className="pl-9"
            />
          </div>
          <Select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} className="sm:w-48">
            <option value="roll">Sort by roll number</option>
            <option value="name">Sort by name</option>
            <option value="score">Sort by course score</option>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setSelected((current) => {
                if (allEligibleSelected) return new Set();
                const next = new Set(current);
                for (const candidate of eligible) next.add(candidate.studentId);
                return next;
              })
            }
            disabled={eligible.length === 0}
          >
            {allEligibleSelected ? 'Clear selection' : `Select all ${eligible.length} eligible`}
          </Button>
          <Button size="sm" onClick={() => setDispatching(true)} disabled={selected.size === 0}>
            <Send className="h-3.5 w-3.5" />
            Send shortlist ({selected.size})
          </Button>
        </div>
      </div>

      <TableWrap>
        <Table>
          <THead>
            <TR>
              <TH className="w-10" />
              <TH>Student</TH>
              <TH>Course</TH>
              <TH>Score</TH>
              <TH>Backlogs</TH>
              <TH>Skills</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((candidate) => (
              <TR key={candidate.studentId} className={cn(!candidate.eligible && 'opacity-60')}>
                <TD>
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={selected.has(candidate.studentId)}
                    disabled={!candidate.eligible}
                    onChange={() => toggle(candidate.studentId)}
                    aria-label={`Select ${candidate.fullName}`}
                  />
                </TD>
                <TD>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-foreground">{candidate.fullName}</p>
                    {candidate.blacklistedUntil ? <Badge variant="warning">Blacklisted</Badge> : null}
                  </div>
                  <p className="text-[12px] text-muted-foreground">
                    {candidate.rollNumber} · {candidate.email}
                  </p>
                  {!candidate.eligible && candidate.reasons.length > 0 ? (
                    <p className="mt-0.5 text-[12px] text-destructive">{candidate.reasons[0]}</p>
                  ) : null}
                </TD>
                <TD className="text-muted-foreground">{candidate.ongoing?.courseName ?? '—'}</TD>
                <TD className="font-medium">
                  {scoreText(
                    candidate.ongoing?.scoreType ?? null,
                    candidate.ongoing?.scoreValue ?? null,
                    candidate.ongoing?.scoreScale ?? null,
                  )}
                </TD>
                <TD className="text-muted-foreground">{candidate.ongoing?.activeBacklogs ?? '—'}</TD>
                <TD className="text-muted-foreground">
                  {candidate.totalSkills === 0 ? '—' : `${candidate.matchedSkills}/${candidate.totalSkills}`}
                </TD>
                <TD>
                  {candidate.dispatched ? (
                    <Badge variant="success">
                      <Check className="mr-1 h-3 w-3" />
                      Notified
                    </Badge>
                  ) : candidate.shortlisted ? (
                    <Badge variant="outline">Selected</Badge>
                  ) : candidate.eligible ? (
                    <Badge variant="secondary">Eligible</Badge>
                  ) : (
                    <Badge variant="destructive">Not eligible</Badge>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </TableWrap>

      {rows.length === 0 ? (
        <p className="text-center text-[13px] text-muted-foreground">No student matches that search.</p>
      ) : null}

      {dispatching ? (
        <Dialog open onOpenChange={(open) => (open ? undefined : setDispatching(false))}>
          <DialogContent
            title="Send this shortlist"
            description={`${selected.size} student${selected.size === 1 ? '' : 's'} will be notified and can read the conversation with your placement cell.`}
          >
            <div className="space-y-3">
              <Textarea
                rows={4}
                value={message}
                maxLength={2000}
                placeholder="Optional note for the students: interview dates, documents, next steps…"
                onChange={(event) => setMessage(event.target.value)}
              />
              {dispatch.isError ? <Alert tone="error">{errorMessage(dispatch.error)}</Alert> : null}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDispatching(false)} disabled={dispatch.isPending}>
                  Cancel
                </Button>
                <Button onClick={() => dispatch.mutate()} disabled={dispatch.isPending}>
                  {dispatch.isPending ? <Spinner /> : <Send className="h-4 w-4" />}
                  Send to {selected.size}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}

      <p className="text-[12px] text-muted-foreground">
        Scores are shown in this institute&apos;s own system ({scoreSystem === 'CGPA' ? 'CGPA' : 'percentage'}).
        {request.criteria.femaleOnly ? ' This request invites female applicants only.' : ''}
      </p>
    </div>
  );
};
