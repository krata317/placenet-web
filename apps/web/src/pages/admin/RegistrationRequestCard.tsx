import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { RegistrationRequestSummary } from '@placenet/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/form';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Alert, Spinner } from '@/components/ui/feedback';
import { useRegistrationDecision } from '@/hooks/useAdmin';
import { errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/utils';

const kindLabel = (kind: RegistrationRequestSummary['kind']) => (kind === 'INSTITUTE' ? 'Institute' : 'Recruiter');

const nameOf = (request: RegistrationRequestSummary) =>
  request.kind === 'INSTITUTE' ? request.instituteName ?? 'Institute' : request.companyName ?? 'Company';

const detailOf = (request: RegistrationRequestSummary) =>
  request.kind === 'INSTITUTE'
    ? [request.district, request.state].filter(Boolean).join(', ') || request.aisheCode
    : request.website ?? '';

/**
 * One request, with the approve/reject decision behind a dialog so the remarks
 * can be written before anything is sent.
 */
export const RegistrationRequestCard = ({ request }: { request: RegistrationRequestSummary }) => {
  const [decision, setDecision] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [remarks, setRemarks] = useState('');
  const mutation = useRegistrationDecision();

  const pending = request.status === 'PENDING';

  const close = () => {
    setDecision(null);
    setRemarks('');
    mutation.reset();
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-soft sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{kindLabel(request.kind)}</Badge>
            {request.status === 'PENDING' ? <Badge variant="warning">Waiting</Badge> : null}
            {request.status === 'APPROVED' ? <Badge variant="success">Approved</Badge> : null}
            {request.status === 'REJECTED' ? <Badge variant="destructive">Rejected</Badge> : null}
          </div>
          <p className="mt-2 truncate text-[14px] font-semibold text-foreground">{nameOf(request)}</p>
          <p className="text-[12px] text-muted-foreground">
            {detailOf(request) ? `${detailOf(request)} · ` : ''}
            {request.email}
          </p>
          {request.aisheCode ? <p className="text-[12px] text-muted-foreground">AISHE {request.aisheCode}</p> : null}
          <p className="mt-1 text-[12px] text-muted-foreground">Sent {formatDate(request.createdAt)}</p>
        </div>

        {pending ? (
          <div className="flex shrink-0 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDecision('REJECT');
                setRemarks('');
              }}
            >
              <X className="h-3.5 w-3.5" />
              Reject
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setDecision('APPROVE');
                setRemarks('');
              }}
            >
              <Check className="h-3.5 w-3.5" />
              Approve
            </Button>
          </div>
        ) : (
          <div className="text-right text-[12px] text-muted-foreground">
            <p>{request.decidedByName ? `by ${request.decidedByName}` : 'Decided'}</p>
            {request.decidedAt ? <p>{formatDate(request.decidedAt)}</p> : null}
          </div>
        )}
      </div>

      {request.description ? (
        <p className="mt-3 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
          {request.description}
        </p>
      ) : null}

      {request.remarks ? (
        <p className="mt-3 text-[12px] text-muted-foreground">
          <span className="font-medium text-foreground">Remarks:</span> {request.remarks}
        </p>
      ) : null}

      <Dialog open={decision !== null} onOpenChange={(open) => (open ? undefined : close())}>
        <DialogContent
          title={decision === 'APPROVE' ? `Approve ${nameOf(request)}?` : `Reject ${nameOf(request)}?`}
          description={
            decision === 'APPROVE'
              ? 'The account is created and the applicant is emailed. They sign in with the password they chose.'
              : 'The applicant is emailed. They can register again with more detail.'
          }
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-muted/30 p-4 text-[13px]">
              <p className="font-medium text-foreground">{nameOf(request)}</p>
              <p className="text-muted-foreground">{request.email}</p>
            </div>

            <Field
              label="Remarks"
              htmlFor="remarks"
              hint={decision === 'APPROVE' ? 'Optional — included in the approval email.' : 'Optional — tell them why.'}
            >
              <Textarea id="remarks" rows={3} maxLength={1000} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
            </Field>

            {mutation.isError ? <Alert tone="error">{errorMessage(mutation.error)}</Alert> : null}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close} disabled={mutation.isPending}>
                Cancel
              </Button>
              <Button
                variant={decision === 'REJECT' ? 'destructive' : 'default'}
                disabled={mutation.isPending}
                onClick={() => {
                  if (!decision) return;
                  mutation.mutate({ id: request.id, action: decision, remarks: remarks.trim() === '' ? null : remarks }, {
                    onSuccess: close,
                  });
                }}
              >
                {mutation.isPending ? <Spinner /> : null}
                {decision === 'APPROVE' ? 'Approve' : 'Reject'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
