import { useQuery } from '@tanstack/react-query';
import type { CourseSummary, SkillSummary, StudentProfile } from '@placenet/shared';
import { api } from '@/lib/api';

export const profileQueryKey = ['student', 'profile'] as const;
export const dashboardQueryKey = ['student', 'dashboard'] as const;
export const notificationsQueryKey = ['student', 'notifications'] as const;
/** The signed-in student's own institute catalogue, including inactive skills. */
export const skillCatalogueQueryKey = ['skills', 'catalogue'] as const;
/** The signed-in student's own institute catalogue, including inactive courses. */
export const courseCatalogueQueryKey = ['courses', 'catalogue'] as const;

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

export function useCourseCatalogue() {
  return useQuery({
    queryKey: courseCatalogueQueryKey,
    queryFn: () => api.get<{ items: CourseSummary[] }>('/courses').then((response) => response.items),
    staleTime: 60_000,
  });
}

/** The active courses of one institute, for a recruiter building a request. */
export function useInstituteCourseCatalogue(instituteId: string | undefined) {
  return useQuery({
    queryKey: ['institutes', instituteId, 'courses'],
    queryFn: () =>
      api.get<{ items: CourseSummary[] }>(`/institutes/${instituteId}/courses`).then((response) => response.items),
    enabled: Boolean(instituteId),
    staleTime: 60_000,
  });
}
