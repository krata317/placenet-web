import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, Search, Users } from 'lucide-react';
import type { InstituteStudentListItem, Paginated } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { formatDate, scoreText } from '@/lib/utils';

const PAGE_SIZE = 20;

export const InstituteStudentsPage = () => {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const students = useQuery({
    queryKey: ['institute', 'students', query, page],
    queryFn: () => api.get<Paginated<InstituteStudentListItem>>(`/institute/students?q=${encodeURIComponent(query)}&page=${page}&pageSize=${PAGE_SIZE}`),
  });

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(search.trim());
  };

  if (students.isError) return <ErrorState message={errorMessage(students.error)} onRetry={() => students.refetch()} />;

  const data = students.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description="Everyone who has joined your workspace, ordered by registration number."
      />

      <form onSubmit={submitSearch} className="flex gap-2">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or email"
            className="pl-9"
          />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
        <a
          href={`/api/institute/students/export?q=${encodeURIComponent(query)}`}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-card px-3.5 text-sm font-medium text-foreground shadow-xs transition-colors hover:bg-accent"
        >
          <Download className="h-4 w-4" />
          Export
        </a>
      </form>

      {students.isLoading ? (
        <LoadingState label="Loading students" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={query ? 'No students match that search' : 'No students have joined yet'}
          description={
            query
              ? 'Try a different name or email address.'
              : 'Share your institute code with students and they will appear here as soon as they register.'
          }
        />
      ) : (
        <>
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Student</TH>
                  <TH>Reg. no.</TH>
                  <TH>Undergraduate</TH>
                  <TH>Score</TH>
                  <TH>Backlogs</TH>
                  <TH>Skills</TH>
                  <TH>Joined</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {data.items.map((student) => (
                  <TR key={student.id}>
                    <TD>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-foreground">{student.fullName}</p>
                        {student.pendingDeletion ? <Badge variant="warning">Leaving</Badge> : null}
                      </div>
                      <p className="text-[12px] text-muted-foreground">{student.email}</p>
                    </TD>
                    <TD className="font-mono text-[13px]">{student.rollNumber}</TD>
                    <TD>
                      {student.undergradDegree ? (
                        <>
                          <p>{student.undergradDegree}</p>
                          <p className="text-[12px] text-muted-foreground">{student.undergradBranch ?? '—'}</p>
                        </>
                      ) : (
                        <span className="text-[12px] text-muted-foreground">Not added</span>
                      )}
                    </TD>
                    <TD>
                      <p className="tabular-nums">
                        {scoreText(student.undergradScoreType, student.undergradScoreValue, student.undergradScoreScale)}
                      </p>
                      <p className="text-[12px] text-muted-foreground">{student.undergradPassingYear ?? '—'}</p>
                    </TD>
                    <TD>
                      {student.activeBacklogs === null ? (
                        <Badge variant="outline">Not reported</Badge>
                      ) : (
                        <Badge variant={student.activeBacklogs === 0 ? 'success' : 'warning'}>{student.activeBacklogs}</Badge>
                      )}
                    </TD>
                    <TD className="tabular-nums">{student.skillCount}</TD>
                    <TD className="text-muted-foreground">{formatDate(student.createdAt)}</TD>
                    <TD className="text-right">
                      <Link to={`/institute/students/${student.id}`} className="text-[13px] font-medium text-foreground hover:text-primary">
                        Open
                      </Link>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>

          <div className="flex items-center justify-between">
            <p className="text-[12px] text-muted-foreground">
              Page {data.page} of {totalPages} · {data.total} {data.total === 1 ? 'student' : 'students'}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
