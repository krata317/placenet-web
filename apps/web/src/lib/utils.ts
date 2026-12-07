import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/\./g, '\\.')}=([^;]*)`));
  return match ? decodeURIComponent(match[1] as string) : null;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes requested',
  REJECTED: 'Rejected',
  CLOSED: 'Closed',
  NONE: 'No shortlist',
  DISPATCHED: 'Sent',
};

export const statusLabel = (status: string): string => STATUS_LABELS[status] ?? status;

export type StatusTone = 'default' | 'secondary' | 'success' | 'warning' | 'destructive' | 'outline';

const STATUS_TONES: Record<string, StatusTone> = {
  DRAFT: 'secondary',
  SUBMITTED: 'warning',
  APPROVED: 'success',
  CHANGES_REQUESTED: 'warning',
  REJECTED: 'destructive',
  CLOSED: 'secondary',
  NONE: 'outline',
  DISPATCHED: 'success',
};

export const statusTone = (status: string): StatusTone => STATUS_TONES[status] ?? 'outline';

export const scoreText = (type: string | null, value: number | null, scale: number | null): string => {
  if (value === null || value === undefined) return '—';
  if (type === 'CGPA') return scale ? `${value} / ${scale} CGPA` : `${value} CGPA`;
  return `${value}%`;
};

export const formatMonths = (months: number): string => {
  if (months <= 0) return '0 months';
  const years = Math.floor(months / 12);
  const remainder = months % 12;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} yr`);
  if (remainder > 0) parts.push(`${remainder} mo`);
  return parts.join(' ');
};

export const employmentTypeLabel = (value: string | null): string =>
  value ? value.replace('_', ' ').toLowerCase().replace(/^\w/, (character) => character.toUpperCase()) : '—';
