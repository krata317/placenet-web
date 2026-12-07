import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { StudentProfile } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { SkillPicker } from '@/components/shared/SkillPicker';
import { api, errorMessage } from '@/lib/api';
import { profileQueryKey } from '@/hooks/useStudent';

/**
 * The student's skills, picked from the global catalogue. They never affect a
 * shortlist; they are what the "compare skills" view measures against.
 */
export const SkillsForm = ({ profile }: { profile: StudentProfile }) => {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string[]>(profile.skills.map((skill) => skill.id));

  useEffect(() => {
    setSelected(profile.skills.map((skill) => skill.id));
  }, [profile.skills]);

  const save = useMutation({
    mutationFn: () => api.put<{ profile: StudentProfile }>('/student/me/skills', { skillIds: selected }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: profileQueryKey });
      void queryClient.invalidateQueries({ queryKey: ['student'] });
    },
  });

  const dirty =
    selected.length !== profile.skills.length || selected.some((id) => !profile.skills.some((skill) => skill.id === id));

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted-foreground">
        Pick everything you can do. Recruiters see the overlap when they shortlist you, and you can check it yourself
        on each request.
      </p>

      <SkillPicker value={selected} onChange={setSelected} id="student-skills" />

      {save.isError ? <Alert tone="error">{errorMessage(save.error)}</Alert> : null}

      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-muted-foreground">
          {selected.length} selected
          {profile.skills.length !== selected.length ? ` · ${profile.skills.length} saved` : ''}
        </p>
        <Button onClick={() => save.mutate()} disabled={save.isPending || !dirty}>
          {save.isPending ? <Spinner /> : null}
          Save skills
        </Button>
      </div>
    </div>
  );
};
