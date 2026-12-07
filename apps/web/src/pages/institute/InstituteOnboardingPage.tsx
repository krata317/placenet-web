import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Search, Trash2, UserPlus, X } from 'lucide-react';
import type { OnboardingRequestSummary } from '@placenet/shared';
import { ONBOARDING_WINDOW_DAYS } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Alert, EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input, Checkbox } from '@/components/ui/form';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { formatDate } from '@/lib/utils';

const statusTone = (status: OnboardingRequestSummary['status']) => {
  if (status === 'APPROVED') return 'success' as const;
  if (status === 'REJECTED') return 'destructive' as const;
  if (status === 'EXPIRED') return 'outline' as const;
  return 'warning' as const;
};

const statusLabel = (status: OnboardingRequestSummary['status']) =>
  ({ PENDING: 'Waiting', APPROVED: 'Approved', REJECTED: 'Rejected', EXPIRED: 'Expired' })[status];

export const InstituteOnboardingPage = () => {
  const queryClient = useQueryClient();
  const [approving, setApproving] = useState<OnboardingRequestSummary | null>(null);
  const [approveRoll, setApproveRoll] = useState('');
  const [rejecting, setRejecting] = useState<OnboardingRequestSummary | null>(null);
  const [blockOnReject, setBlockOnReject] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [clearing, setClearing] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ approved: number; failed: { id: string; message: string }[] } | null>(
    null,
  );

  const requests = useQuery({
    queryKey: ['institute', 'onboarding', query],
    queryFn: () =>
      api
        .get<{ items: OnboardingRequestSummary[] }>(`/institute/onboarding?q=${encodeURIComponent(query)}`)
        .then((response) => response.items),
  });

  const decide = useMutation({
    mutationFn: (input: { id: string; action: 'APPROVE' | 'REJECT'; block?: boolean }) =>
      api.post<{ status: string }>(`/institute/onboarding/${input.id}/decision`, {
        action: input.action,
        block: input.block ?? false,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['institute'] });
      setApproving(null);
      setRejecting(null);
      setBulkResult(null);
    },
  });

  /**
   * Approving can also correct the registration number: the request is patched
   * first, then approved, so the account is created with the right number.
   */
  const approve = useMutation({
    mutationFn: async () => {
      if (!approving) return undefined;
      const next = approveRoll.trim();
      if (next !== approving.rollNumber) {
        await api.patch(`/institute/onboarding/${approving.id}`, { rollNumber: next });
      }
      return api.post<{ status: string }>(`/institute/onboarding/${approving.id}/decision`, { action: 'APPROVE' });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['institute'] });
      setApproving(null);
      setBulkResult(null);
    },
  });

  const clearHistory = useMutation({
    mutationFn: () => api.delete<{ removed: number }>('/institute/onboarding/history'),
    onSuccess: () => {
      setClearing(false);
      queryClient.invalidateQueries({ queryKey: ['institute'] });
    },
  });

  const approveSelected = useMutation({
    mutationFn: () =>
      api.post<{ approved: number; failed: { id: string; message: string }[] }>('/institute/onboarding/approve', {
        ids: selected,
      }),
    onSuccess: (data) => {
      setBulkResult(data);
      setSelected([]);
      queryClient.invalidateQueries({ queryKey: ['institute'] });
    },
  });

  if (requests.isLoading) return <LoadingState label="Loading join requests" />;
  if (requests.isError) return <ErrorState message={errorMessage(requests.error)} onRetry={() => requests.refetch()} />;

  const items = requests.data ?? [];
  const pending = items.filter((item) => item.status === 'PENDING');
  const decided = items.filter((item) => item.status !== 'PENDING');
  const allSelected = pending.length > 0 && pending.every((item) => selected.includes(item.id));
  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const toggleAll = () => setSelected(allSelected ? [] : pending.map((item) => item.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Join requests"
        description={`Students who asked to join your institute. Requests close on their own after ${ONBOARDING_WINDOW_DAYS} days.`}
      />

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search.trim());
          setSelected([]);
          setBulkResult(null);
        }}
      >
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, email or registration number"
            className="pl-9"
          />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      {approveSelected.isError ? <Alert tone="error">{errorMessage(approveSelected.error)}</Alert> : null}

      {bulkResult ? (
        <Alert
          tone={bulkResult.failed.length > 0 ? 'warning' : 'success'}
          title={`${bulkResult.approved} ${bulkResult.approved === 1 ? 'request' : 'requests'} approved`}
        >
          {bulkResult.failed.length > 0
            ? `${bulkResult.failed.length} could not be approved. ${bulkResult.failed[0]?.message ?? ''}`
            : 'The accounts are ready and the students have been emailed.'}
        </Alert>
      ) : null}

      {decide.isError ? <Alert tone="error">{errorMessage(decide.error)}</Alert> : null}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Waiting for you · {pending.length}
          </h2>
          {pending.length > 0 ? (
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-foreground">
                <Checkbox checked={allSelected} onChange={toggleAll} />
                Select all
              </label>
              <Button
                size="sm"
                disabled={selected.length === 0 || approveSelected.isPending}
                onClick={() => approveSelected.mutate()}
              >
                {approveSelected.isPending ? <Spinner /> : <Check className="h-3.5 w-3.5" />}
                Approve selected{selected.length > 0 ? ` (${selected.length})` : ''}
              </Button>
            </div>
          ) : null}
        </div>

        {pending.length === 0 ? (
          <EmptyState
            icon={<UserPlus className="h-5 w-5" />}
            title="Nothing waiting"
            description="New requests appear here as soon as a student asks to join your institute."
          />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH className="w-10" />
                  <TH>Student</TH>
                  <TH>Registration no.</TH>
                  <TH>Requested</TH>
                  <TH>Closes</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {pending.map((request) => (
                  <TR key={request.id}>
                    <TD>
                      <Checkbox
                        checked={selected.includes(request.id)}
                        onChange={() => toggle(request.id)}
                        aria-label={`Select ${request.fullName}`}
                      />
                    </TD>
                    <TD>
                      <p className="font-medium text-foreground">{request.fullName}</p>
                      <p className="text-[12px] text-muted-foreground">{request.email}</p>
                    </TD>
                    <TD className="text-[13px]">{request.rollNumber}</TD>
                    <TD className="text-muted-foreground">{formatDate(request.createdAt)}</TD>
                    <TD className="text-muted-foreground">{formatDate(request.expiresAt)}</TD>
                    <TD>
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          onClick={() => {
                            setApproving(request);
                            setApproveRoll(request.rollNumber);
                          }}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => {
                            setRejecting(request);
                            setBlockOnReject(false);
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </div>

      {decided.length > 0 ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              Past requests · latest {decided.length}
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setClearing(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </Button>
          </div>
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH>Registration no.</TH>
                  <TH>Status</TH>
                  <TH>Decided</TH>
                </TR>
              </THead>
              <TBody>
                {decided.map((request) => (
                  <TR key={request.id}>
                    <TD>
                      <p className="font-medium text-foreground">{request.fullName}</p>
                      <p className="text-[12px] text-muted-foreground">{request.email}</p>
                    </TD>
                    <TD className="text-[13px]">{request.rollNumber}</TD>
                    <TD>
                      <Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>
                    </TD>
                    <TD className="text-muted-foreground">
                      {request.decidedAt ? formatDate(request.decidedAt) : '—'}
                      {request.decidedByName ? (
                        <span className="block text-[12px]">by {request.decidedByName}</span>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        </div>
      ) : null}

      <ConfirmDialog
        open={clearing}
        onOpenChange={(open) => (open ? undefined : setClearing(false))}
        title="Clear past requests?"
        description="Approved and rejected join requests are deleted. The students themselves, their accounts and their profiles are untouched."
        confirmLabel="Clear"
        onConfirm={() => clearHistory.mutate()}
        busy={clearHistory.isPending}
      />

      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(open) => (open ? undefined : setApproving(null))}
        title="Approve this request?"
        description={
          approving
            ? `${approving.fullName} gets an account immediately and can sign in with the password they chose.`
            : undefined
        }
        confirmLabel="Approve"
        tone="default"
        busy={approve.isPending}
        onConfirm={() => approve.mutate()}
      >
        <div className="space-y-4">
          {approve.isError ? <Alert tone="error">{errorMessage(approve.error)}</Alert> : null}

          <Field
            label="Registration number"
            htmlFor="approveRollNumber"
            hint="Correct it here if the student typed it wrong."
            required
          >
            <Input
              id="approveRollNumber"
              value={approveRoll}
              onChange={(event) => setApproveRoll(event.target.value)}
              autoComplete="off"
            />
          </Field>

          <p className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
            It identifies this student for the rest of their course.
          </p>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={rejecting !== null}
        onOpenChange={(open) => (open ? undefined : setRejecting(null))}
        title="Reject this request?"
        description={
          rejecting
            ? `${rejecting.fullName} is told the request was not approved.`
            : undefined
        }
        confirmLabel="Reject"
        busy={decide.isPending}
        onConfirm={() => rejecting && decide.mutate({ id: rejecting.id, action: 'REJECT', block: blockOnReject })}
      >
        <div className="space-y-4">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-muted/30 px-4 py-3">
            <Checkbox
              checked={blockOnReject}
              onChange={(event) => setBlockOnReject(event.target.checked)}
              className="mt-0.5"
            />
            <span className="text-[13px] leading-relaxed text-foreground">
              Also block <span className="font-medium">{rejecting?.email}</span> from joining this institute
              <span className="mt-0.5 block text-[12px] text-muted-foreground">
                You can unblock it later from Settings.
              </span>
            </span>
          </label>
        </div>
      </ConfirmDialog>
    </div>
  );
};
