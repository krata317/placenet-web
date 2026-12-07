import { useQuery } from '@tanstack/react-query';
import type { SkillOption } from '@placenet/shared';
import { api } from '@/lib/api';

export const skillsQueryKey = ['skills', 'global'] as const;

/**
 * The global skill catalogue. It is the same list for every account, so one
 * cache entry serves the student profile and the recruiter editor.
 */
export function useSkills() {
  return useQuery({
    queryKey: skillsQueryKey,
    queryFn: () => api.get<{ items: SkillOption[] }>('/skills').then((response) => response.items),
    staleTime: 5 * 60_000,
  });
}
