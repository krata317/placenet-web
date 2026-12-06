import { useQuery } from '@tanstack/react-query';
import type { InstituteSummary, InstitutionOption } from '@placenet/shared';
import { api } from '@/lib/api';

/**
 * The AISHE directory, for an institute registering itself. Only searched once
 * the query is long enough, so the 70,000-row dataset is never shipped to the
 * browser.
 */
export function useInstituteDirectory(query: string) {
  const needle = query.trim();
  return useQuery({
    queryKey: ['directory', 'institutions', needle],
    queryFn: () =>
      api
        .get<{ items: InstitutionOption[] }>(`/registrations/institutions/search?q=${encodeURIComponent(needle)}`)
        .then((response) => response.items),
    enabled: needle.length >= 2,
    staleTime: 60_000,
  });
}

/** Institutes that already have an account, for the student's join form. */
export function useRegisteredInstitutes(query: string) {
  const needle = query.trim();
  return useQuery({
    queryKey: ['institutes', 'public', needle],
    queryFn: () =>
      api.get<{ items: InstituteSummary[] }>(`/institutes?q=${encodeURIComponent(needle)}`).then((response) => response.items),
    staleTime: 30_000,
  });
}
