import { useState } from 'react';
import { Search } from 'lucide-react';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/form';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { useAdminInstitutes } from '@/hooks/useAdmin';
import { errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/utils';

export const AdminInstitutesPage = () => {
  const [search, setSearch] = useState('');
  const institutes = useAdminInstitutes();

  if (institutes.isError) return <ErrorState message={errorMessage(institutes.error)} onRetry={() => institutes.refetch()} />;
  if (institutes.isLoading) return <LoadingState label="Loading institutes" />;

  const needle = search.trim().toLowerCase();
  const items = (institutes.data ?? []).filter((institute) =>
    [institute.name, institute.aisheCode, institute.state, institute.district]
      .some((value) => value.toLowerCase().includes(needle)),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Institutes"
        description="Every institute with an account, and how many students it currently holds."
      />

      <div className="relative w-full sm:max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search institutes" className="pl-9" />
      </div>

      {items.length === 0 ? (
        <EmptyState
          title={needle ? 'No institute matches that search' : 'No institutes yet'}
          description={needle ? 'Try a different term.' : 'Approved institutes appear here.'}
        />
      ) : (
        <TableWrap>
          <Table>
            <THead>
              <TR>
                <TH>Institute</TH>
                <TH>AISHE code</TH>
                <TH>Location</TH>
                <TH>Students</TH>
                <TH>Joined</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((institute) => (
                <TR key={institute.id}>
                  <TD className="font-medium text-foreground">{institute.name}</TD>
                  <TD className="font-mono text-[13px] text-muted-foreground">{institute.aisheCode}</TD>
                  <TD className="text-muted-foreground">
                    {institute.district}, {institute.state}
                  </TD>
                  <TD>
                    <Badge variant={institute.studentCount > 0 ? 'info' : 'outline'}>{institute.studentCount}</Badge>
                  </TD>
                  <TD className="text-muted-foreground">{formatDate(institute.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrap>
      )}
    </div>
  );
};
