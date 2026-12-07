/**
 * Copy shown wherever a historical record points at an account that has since
 * been deleted. The API returns `null` names plus a `*Deleted` flag; the UI
 * renders these strings so every surface says the same thing.
 */
export const DELETED_ACCOUNT_NOTICE = {
  STUDENT: 'This student no longer exists on the platform.',
  RECRUITER: 'This recruiter no longer exists on the platform.',
  INSTITUTE: 'This institute no longer exists on the platform.',
} as const;

/** How long an onboarding request waits for an institute decision. */
export const ONBOARDING_WINDOW_DAYS = 14;

/** How long a scheduled deletion waits before it becomes permanent. */
export const DELETION_GRACE_DAYS = 14;

/** The platform administrator's fixed identity. The password is random. */
export const PLACENET_ADMIN_USERNAME = 'PlacenetAdmin';
export const PLACENET_ADMIN_EMAIL = 'placenet.admin@gmail.com';

/**
 * A closed conversation is readable for this long, then deleted for good.
 * Requests and shortlists stay; only the messages and their channel go.
 */
export const ANNOUNCEMENT_RETENTION_DAYS = 90;

/** How many messages one page of a conversation returns. */
export const ANNOUNCEMENT_PAGE_SIZE = 100;

/** The two conversations every hiring request opens. */
export const CHANNEL_LABEL = {
  RECRUITER_INSTITUTE: 'Recruiter and placement cell',
  INSTITUTE_STUDENTS: 'Placement cell and shortlisted students',
} as const;

/** Statuses that still expect something to happen. */
export const ACTIVE_REQUEST_STATUSES = ['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED'] as const;

/** Statuses that are finished. */
export const CLOSED_REQUEST_STATUSES = ['REJECTED', 'CLOSED'] as const;
