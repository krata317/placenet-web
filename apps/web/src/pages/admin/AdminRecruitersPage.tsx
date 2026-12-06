import { useState } from 'react';
import { Search } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/form';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { useAdminRecruiters } from '@/hooks/useAdmin';
import { errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export const AdminRecruitersPage = () => {
  const [search, setSearch] = useState('');
  const recruiters = useAdminRecruiters();

  if (recruiters.isError) return <ErrorState message={errorMessage(recruiters.error)} onRetry={() => recruiters.refetch()} />;
  if (recruiters.isLoading) return <LoadingState label="Loading recruiters" />;

  const needle = search.trim().toLowerCase();
  const items = (recruiters.data ?? []).filter((recruiter) =>
    [recruiter.companyName, recruiter.email, recruiter.username ?? ''].some((value) => value.toLowerCase().includes(needle)),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Recruiters"
        description="Every company with an account, and how many hiring requests it has sent."
      />

      <div className="relative w-full sm:max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search recruiters" className="pl-9" />
      </div>

      {items.length === 0 ? (
        <EmptyState
          title={needle ? 'No recruiter matches that search' : 'No recruiters yet'}
          description={needle ? 'Try a different term.' : 'Approved recruiters appear here.'}
        />
      ) : (
        <TableWrap>
          <Table>
            <THead>
              <TR>
                <TH>Company</TH>
                <TH>Sign-in</TH>
                <TH>Requests</TH>
                <TH>Joined</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((recruiter) => (
                <TR key={recruiter.id}>
                  <TD className="font-medium text-foreground">{recruiter.companyName}</TD>
                  <TD className="text-muted-foreground">
                    <p>{recruiter.email}</p>
                    <p className="text-[12px]">{recruiter.username ? `@${recruiter.username}` : 'No username yet'}</p>
                  </TD>
                  <TD>
                    <Badge variant={recruiter.requestCount > 0 ? 'info' : 'outline'}>{recruiter.requestCount}</Badge>
                  </TD>
                  <TD className="text-muted-foreground">{formatDate(recruiter.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrap>
      )}
    </div>
  );
};
