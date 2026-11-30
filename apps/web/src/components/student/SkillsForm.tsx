import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import type { StudentProfile } from '@placenet/shared';
import { Alert, EmptyState, LoadingState, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Checkbox, Input } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api';
import { profileQueryKey, useSkillCatalogue } from '@/hooks/useStudent';

export const SkillsForm = ({ profile }: { profile: StudentProfile }) => {
  const queryClient = useQueryClient();
  const catalogue = useSkillCatalogue();
  const [selected, setSelected] = useState<string[]>(profile.skills.map((skill) => skill.id));
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSelected(profile.skills.map((skill) => skill.id));
  }, [profile.skills]);

  const activeSkills = useMemo(() => (catalogue.data ?? []).filter((skill) => skill.active), [catalogue.data]);

  // Skills the institute has since deactivated stay linked until the student
  // removes them. They are listed separately, otherwise they would be selected
  // but invisible and impossible to deselect.
  const retiredSelected = useMemo(
    () => (catalogue.data ?? []).filter((skill) => !skill.active && selected.includes(skill.id)),
    [catalogue.data, selected],
  );

  const activeSelectedCount = useMemo(
    () => selected.filter((id) => activeSkills.some((skill) => skill.id === id)).length,
    [selected, activeSkills],
  );

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? activeSkills.filter((skill) => skill.name.toLowerCase().includes(query)) : activeSkills;
  }, [activeSkills, search]);

  const save = useMutation({
    mutationFn: () => api.put<{ profile: StudentProfile }>('/student/me/skills', { skillIds: selected }),
    onSuccess: (data) => {
      queryClient.setQueryData(profileQueryKey, data.profile);
      queryClient.invalidateQueries({ queryKey: ['student'] });
    },
  });

  const toggle = (id: string) => {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  if (catalogue.isLoading) return <LoadingState label="Loading skill catalogue" />;

  if (catalogue.isError) {
    return <Alert tone="error">{errorMessage(catalogue.error)}</Alert>;
  }

  if (activeSkills.length === 0 && retiredSelected.length === 0) {
    return (
      <EmptyState
        title="The skill catalogue is empty"
        description="A placement administrator needs to add skills before students can select them. This keeps skill names consistent for eligibility matching."
      />
    );
  }

  return (
    <div className="space-y-4">
      {activeSkills.length > 0 ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search skills" className="pl-8" />
            </div>
            <p className="text-sm text-muted-foreground">
              {activeSelectedCount} of {activeSkills.length} available skills selected
            </p>
          </div>

          <div className="max-h-80 overflow-y-auto rounded-md border border-border bg-card p-3">
            {visible.length === 0 ? (
              <p className="px-1 py-6 text-center text-sm text-muted-foreground">No skills match “{search}”.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {visible.map((skill) => (
                  <label
                    key={skill.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                  >
                    <Checkbox checked={selected.includes(skill.id)} onChange={() => toggle(skill.id)} />
                    <span className="truncate">{skill.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <Alert tone="info" title="No skills are currently offered">
          Your institute has not published any skills yet. The skills below stay on your profile until you remove them.
        </Alert>
      )}

      {retiredSelected.length > 0 ? (
        <div className="rounded-md border border-warning/40 bg-warning/10 p-3">
          <p className="text-sm font-medium text-warning">No longer offered by your institute</p>
          <p className="mt-1 text-xs leading-relaxed text-warning">
            These skills were removed from the catalogue after you selected them. They stay on your profile until you
            remove them, and they cannot be added back.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {retiredSelected.map((skill) => (
              <Button key={skill.id} variant="outline" size="sm" onClick={() => toggle(skill.id)}>
                {skill.name}
                <span aria-hidden>×</span>
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {save.isError ? <Alert tone="error">{errorMessage(save.error)}</Alert> : null}
      {save.isSuccess ? <Alert tone="success">Skills updated.</Alert> : null}

      <div className="flex justify-end">
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          {save.isPending ? <Spinner /> : null}
          Save skills
        </Button>
      </div>
    </div>
  );
};
