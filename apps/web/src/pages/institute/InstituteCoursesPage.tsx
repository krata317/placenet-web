import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GraduationCap, Pencil, Plus, Search } from 'lucide-react';
import type { CourseRecord } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Alert, EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { formatDate } from '@/lib/utils';

export const InstituteCoursesPage = () => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<CourseRecord | null>(null);
  const [editName, setEditName] = useState('');

  const courses = useQuery({
    queryKey: ['institute', 'courses', query],
    queryFn: () =>
      api.get<{ items: CourseRecord[] }>(`/institute/courses?q=${encodeURIComponent(query)}`).then((response) => response.items),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['institute', 'courses'] });

  const create = useMutation({
    mutationFn: (name: string) => api.post<{ course: CourseRecord }>('/institute/courses', { name }),
    onSuccess: () => {
      setNewName('');
      refresh();
      queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
  });

  const update = useMutation({
    mutationFn: (input: { id: string; name?: string; active?: boolean }) =>
      api.patch<{ course: CourseRecord }>(`/institute/courses/${input.id}`, { name: input.name, active: input.active }),
    onSuccess: () => {
      refresh();
      queryClient.invalidateQueries({ queryKey: ['courses'] });
      setEditing(null);
    },
  });

  if (courses.isError) return <ErrorState message={errorMessage(courses.error)} onRetry={() => courses.refetch()} />;

  const items = courses.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Course catalogue"
        description="The courses students pick from and recruiters filter by. Name them exactly how your institute does."
      />

      <Card>
        <CardContent className="space-y-3">
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              if (newName.trim().length >= 2) create.mutate(newName.trim());
            }}
          >
            <Field label="Add a course" htmlFor="newCourse" className="flex-1">
              <Input
                id="newCourse"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="e.g. B.Tech Computer Science"
                maxLength={120}
              />
            </Field>
            <Button type="submit" disabled={create.isPending || newName.trim().length < 2}>
              {create.isPending ? <Spinner /> : <Plus className="h-4 w-4" />}
              Add course
            </Button>
          </form>
          {create.isError ? <Alert tone="error">{errorMessage(create.error)}</Alert> : null}
          {create.isSuccess ? <Alert tone="success">Course added.</Alert> : null}
        </CardContent>
      </Card>

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search.trim());
        }}
      >
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search courses" className="pl-9" />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      {update.isError ? <Alert tone="error">{errorMessage(update.error)}</Alert> : null}

      {courses.isLoading ? (
        <LoadingState label="Loading courses" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<GraduationCap className="h-5 w-5" />}
          title={query ? 'No courses match that search' : 'No courses yet'}
          description={query ? 'Try a different term.' : 'Add the first course your students can choose from.'}
        />
      ) : (
        <TableWrap>
          <Table>
            <THead>
              <TR>
                <TH>Course</TH>
                <TH>Status</TH>
                <TH>In use</TH>
                <TH>Added</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {items.map((course) => (
                <TR key={course.id}>
                  <TD className="font-medium text-foreground">{course.name}</TD>
                  <TD>
                    <Badge variant={course.active ? 'success' : 'outline'}>{course.active ? 'Active' : 'Hidden'}</Badge>
                  </TD>
                  <TD className="tabular-nums text-muted-foreground">{course.usageCount}</TD>
                  <TD className="text-muted-foreground">{formatDate(course.createdAt)}</TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Rename ${course.name}`}
                        onClick={() => {
                          setEditing(course);
                          setEditName(course.name);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={update.isPending}
                        onClick={() => update.mutate({ id: course.id, active: !course.active })}
                      >
                        {course.active ? 'Hide' : 'Restore'}
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrap>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => (open ? undefined : setEditing(null))}>
        <DialogContent title="Rename course" description="The new name appears everywhere this course is used.">
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (editing && editName.trim().length >= 2) update.mutate({ id: editing.id, name: editName.trim() });
            }}
          >
            <Field label="Course name" htmlFor="editCourseName">
              <Input id="editCourseName" value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={120} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={update.isPending || editName.trim().length < 2}>
                {update.isPending ? <Spinner /> : null}
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
