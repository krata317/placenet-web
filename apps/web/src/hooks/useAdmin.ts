import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminInstituteRow, AdminRecruiterRow, AdminStats, RegistrationRequestSummary } from '@placenet/shared';
import { api } from '@/lib/api';

export const adminQueryKey = ['admin'] as const;

export function useAdminStats() {
  return useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: () => api.get<AdminStats>('/admin/stats'),
  });
}

export function useAdminInstitutes() {
  return useQuery({
    queryKey: ['admin', 'institutes'],
    queryFn: () => api.get<{ items: AdminInstituteRow[] }>('/admin/institutes').then((response) => response.items),
  });
}

export function useAdminRecruiters() {
  return useQuery({
    queryKey: ['admin', 'recruiters'],
    queryFn: () => api.get<{ items: AdminRecruiterRow[] }>('/admin/recruiters').then((response) => response.items),
  });
}

export function useAdminRequests(status?: 'PENDING' | 'APPROVED' | 'REJECTED') {
  return useQuery({
    queryKey: ['admin', 'requests', status ?? 'ALL'],
    queryFn: () =>
      api
        .get<{ items: RegistrationRequestSummary[] }>(`/admin/requests${status ? `?status=${status}` : ''}`)
        .then((response) => response.items),
  });
}

export function useRegistrationDecision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; action: 'APPROVE' | 'REJECT'; remarks: string | null }) =>
      api.post<{ request: RegistrationRequestSummary }>(`/admin/requests/${input.id}/decision`, {
        action: input.action,
        remarks: input.remarks,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminQueryKey });
    },
  });
}
