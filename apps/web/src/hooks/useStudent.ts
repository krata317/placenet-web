import { useQuery } from '@tanstack/react-query';
import type { SkillSummary, StudentProfile } from '@placenet/shared';
import { api } from '@/lib/api';

export const profileQueryKey = ['student', 'profile'] as const;
export const dashboardQueryKey = ['student', 'dashboard'] as const;
export const notificationsQueryKey = ['student', 'notifications'] as const;
/** The signed-in student's own institute catalogue, including inactive skills. */
export const skillCatalogueQueryKey = ['skills', 'catalogue'] as const;

export function useStudentProfile() {
  return useQuery({
    queryKey: profileQueryKey,
    queryFn: () => api.get<{ profile: StudentProfile }>('/student/me/profile').then((response) => response.profile),
  });
}

export function useSkillCatalogue() {
  return useQuery({
    queryKey: skillCatalogueQueryKey,
    queryFn: () => api.get<{ items: SkillSummary[] }>('/skills').then((response) => response.items),
    staleTime: 60_000,
  });
}

/**
 * The active skills of one institute, read from the public catalogue. A
 * recruiter has no institute of their own, so they must name the institute the
 * request is addressed to.
 */
export function useInstituteSkillCatalogue(instituteId: string | undefined) {
  return useQuery({
    queryKey: ['institutes', instituteId, 'skills'],
    queryFn: () =>
      api.get<{ items: SkillSummary[] }>(`/institutes/${instituteId}/skills`).then((response) => response.items),
    enabled: Boolean(instituteId),
    staleTime: 60_000,
  });
}
