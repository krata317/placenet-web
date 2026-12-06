export type Role = 'STUDENT' | 'RECRUITER' | 'INSTITUTE_ADMIN' | 'PLACENET_ADMIN';

/** Why an account is scheduled for deletion. */
export type DeletionSource = 'SELF' | 'INSTITUTE' | 'INSTITUTE_CLOSED';

/**
 * An institute is the tenant boundary: its administrator, students, skills,
 * hiring requests and notifications all belong to exactly one institute.
 * The name, state and district are authoritative copies of the AISHE dataset.
 */
export interface Institute {
  id: string;
  aisheCode: string;
  name: string;
  state: string;
  district: string;
  website: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  /**
   * How this institute records course scores. Chosen once during setup and
   * applied to every course record, so scores are always comparable.
   */
  scoreType: ScoreType;
  /** Set when `scoreType` is CGPA; null for a percentage institute. */
  scoreScale: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The minimal institute identity attached to an authenticated session. */
export interface InstituteSummary {
  id: string;
  name: string;
  aisheCode: string;
  state: string;
  district: string;
  /** How this institute records course scores. */
  scoreType: ScoreType;
  scoreScale: number | null;
}

/**
 * The four academic records a student holds. `ONGOING` is the course they are
 * studying now; `MINOR` is an optional second course. Class 10 and Class 12 are
 * always percentages.
 */
export type EducationLevel = 'CLASS_10' | 'CLASS_12' | 'ONGOING' | 'MINOR';

export type ScoreType = 'PERCENTAGE' | 'CGPA';

export type Gender = 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';

export type RequestStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED';

export type ShortlistStatus = 'NONE' | 'DRAFT' | 'DISPATCHED';

export type SkillMode = 'ALL' | 'ANY';

export type EmploymentType = 'FULL_TIME' | 'INTERNSHIP' | 'PART_TIME' | 'CONTRACT';

export type EligibilityCheckStatus = 'PASS' | 'FAIL' | 'MISSING' | 'SKIPPED';

export type NotificationType = 'SHORTLIST';

export type RegistrationType = 'INSTITUTE' | 'RECRUITER';

export interface EducationRecord {
  id: string;
  level: EducationLevel;
  board: string | null;
  stream: string | null;
  /**
   * The institute course, for the ongoing and minor records. Each institute
   * defines its own list, so no two spellings of the same course have to be
   * reconciled by hand.
   */
  courseId: string | null;
  /** The course name as it read when the record was saved. */
  courseName: string | null;
  passingYear: number | null;
  scoreType: ScoreType | null;
  scoreValue: number | null;
  scoreScale: number | null;
  /** Only meaningful for ONGOING and MINOR: the live backlog count. */
  activeBacklogs: number | null;
}

export interface ExperienceRecord {
  id: string;
  organization: string;
  jobTitle: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  description: string | null;
}

export interface SkillSummary {
  id: string;
  name: string;
  active: boolean;
}

/** One of an institute's courses, as students and recruiters pick it. */
export interface CourseSummary {
  id: string;
  name: string;
  active: boolean;
}

/** A course in an institute's catalogue, as its administrator sees it. */
export interface CourseRecord extends CourseSummary {
  nameKey: string;
  createdAt: string;
  updatedAt: string;
  /** How many student profiles and job roles reference this course. */
  usageCount: number;
}

export interface StudentProfile {
  id: string;
  fullName: string;
  /** The institute's own registration or roll number for this student. */
  rollNumber: string;
  email: string;
  dateOfBirth: string | null;
  gender: Gender | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  linkedin: string | null;
  github: string | null;
  portfolio: string | null;
  /** A publicly readable link to the student's resume. Collected during setup. */
  resumeUrl: string | null;
  emailNotifications: boolean;
  createdAt: string;
  updatedAt: string;
  education: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: SkillSummary[];
}

export interface JobCriteria {
  minClass10Percentage: number | null;
  minClass12Percentage: number | null;
  /** Always the institute's own scoring system; filled in by the server. */
  courseScoreType: ScoreType | null;
  minCourseScore: number | null;
  courseScoreScale: number | null;
  /** Course ids from the institute's own catalogue. Empty means any course. */
  allowedCourseIds: string[];
  graduationYears: number[];
  maxActiveBacklogs: number | null;
  minExperienceMonths: number | null;
  skillMode: SkillMode;
  requiredSkillIds: string[];
  optionalSkillIds: string[];
  /** When true, only students whose recorded gender is female are eligible. */
  femaleOnly: boolean;
}

export interface JobRole {
  id: string;
  title: string;
  description: string;
  location: string | null;
  employmentType: EmploymentType | null;
  registrationUrl: string;
  criteria: JobCriteria;
  status: RequestStatus;
  shortlistStatus: ShortlistStatus;
  shortlistedCount: number;
  dispatchedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewEvent {
  id: string;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  note: string | null;
  /** `SYSTEM` marks an automatic decision, such as closing requests when an account is removed. */
  actorRole: string;
  actorId: string | null;
  at: string;
}

export interface HiringRequest {
  id: string;
  title: string;
  assessmentInstructions: string | null;
  status: RequestStatus;
  /** The recruiter who submitted the request. */
  recruiterId: string;
  /** `null` once the recruiter's account has been deleted. */
  recruiterName: string | null;
  /** True when the recruiter deleted their account; the request is then read-only. */
  recruiterDeleted: boolean;
  /** The institute the request was sent to. */
  instituteId: string;
  /** `null` once the institute's account has been deleted. */
  instituteName: string | null;
  /** True when the institute was deleted; the request is then read-only. */
  instituteDeleted: boolean;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  roles: JobRole[];
  reviewEvents?: ReviewEvent[];
}

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  recruiterName: string;
  roleTitle: string;
  registrationUrl: string;
  createdAt: string;
  readAt: string | null;
  roleId: string;
  requestId: string;
}

export interface EligibilityCheck {
  key: string;
  label: string;
  status: EligibilityCheckStatus;
  requirement: string;
  observed: string;
  detail: string | null;
}

export interface CandidateEvaluation {
  studentId: string;
  fullName: string;
  email: string;
  eligible: boolean;
  checks: EligibilityCheck[];
  matchedSkills: string[];
  missingSkills: string[];
  reasons: string[];
  /** The course the student is studying now. Null until they complete setup. */
  ongoing: {
    courseName: string | null;
    passingYear: number | null;
    scoreType: ScoreType | null;
    scoreValue: number | null;
    scoreScale: number | null;
    activeBacklogs: number | null;
  } | null;
  /** The optional minor course, shown for context but not used for eligibility. */
  minorCourseName: string | null;
  class10Percentage: number | null;
  class12Percentage: number | null;
  experienceMonths: number;
  skills: string[];
  shortlistStatus: ShortlistStatus | null;
}

/** The recruiter's own company details. A recruiter has no institute affiliation. */
export interface RecruiterProfile {
  id: string;
  email: string;
  /** Null until the recruiter completes the first-login step. */
  username: string | null;
  companyName: string;
  website: string | null;
  contactPersonName: string;
  contactPhone: string;
  description: string | null;
  emailNotifications: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  role: Role;
  email: string;
  displayName: string;
  username?: string;
  /**
   * True until the account finishes the one-time setup that follows approval.
   * While it is true the app sends the account straight to its setup screen.
   */
  needsSetup: boolean;
  /** The institute this account belongs to. Resolved from the database on every request. */
  institute: InstituteSummary | null;
  emailNotifications: boolean;
  /**
   * Set while the account is scheduled for deletion. The account can sign in to
   * cancel, but every other area is closed until it does.
   */
  deletionScheduledAt: string | null;
  /** Who scheduled it, so the notice can explain why. */
  deletionSource: DeletionSource | null;
}

export interface ProfileCompletion {
  percent: number;
  completed: number;
  total: number;
  missing: string[];
}

export interface StudentDashboard {
  profile: StudentProfile;
  completion: ProfileCompletion;
  unreadNotifications: number;
  recentNotifications: NotificationRecord[];
  totalNotifications: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface InstituteStats {
  students: number;
  /** Active students plus those scheduled for removal; the list shows both. */
  studentsLeaving: number;
  skills: number;
  courses: number;
  requestsAwaitingReview: number;
  approvedRequests: number;
  notificationsSent: number;
  dispatches: number;
  /** Onboarding requests waiting for an institute decision. */
  pendingOnboarding: number;
}

export interface InstituteStudentListItem {
  id: string;
  fullName: string;
  rollNumber: string;
  email: string;
  city: string | null;
  state: string | null;
  activeBacklogs: number | null;
  createdAt: string;
  courseName: string | null;
  coursePassingYear: number | null;
  courseScoreType: ScoreType | null;
  courseScoreValue: number | null;
  courseScoreScale: number | null;
  skillCount: number;
  /** True while the institute has scheduled this student for deletion. */
  pendingDeletion: boolean;
  deletionScheduledAt: string | null;
}

export interface DispatchSummary {
  roleId: string;
  roleTitle: string;
  requestId: string;
  requestTitle: string;
  /** `null` once the recruiter's account has been deleted. */
  recruiterName: string | null;
  dispatchedAt: string | null;
  recipientCount: number;
  readCount: number;
}

/** Returned by the AISHE lookup so the form can show the official record. */
/** One institute in the bundled AISHE directory, as the picker shows it. */
export interface InstitutionOption {
  aisheCode: string;
  name: string;
  state: string;
  district: string;
  /** True when the institute already has an account on Placenet. */
  registered: boolean;
}

export interface InstitutionLookup {
  aisheCode: string;
  name: string;
  state: string;
  district: string;
}

export interface RegistrationStartResult {
  pendingId: string;
  email: string;
  expiresAt: string;
  /** Present for institute registrations: the official AISHE record that was chosen. */
  institution?: InstitutionLookup;
}

/** Returned once the mailbox is verified; the token authorises the request. */
export interface RegistrationVerifyResult {
  requestToken: string;
  expiresAt: string;
}

export type RegistrationRequestKind = 'INSTITUTE' | 'RECRUITER';
export type RegistrationRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** One institute or recruiter waiting for the Placenet admin's decision. */
export interface RegistrationRequestSummary {
  id: string;
  kind: RegistrationRequestKind;
  email: string;
  status: RegistrationRequestStatus;
  description: string | null;
  instituteName: string | null;
  aisheCode: string | null;
  state: string | null;
  district: string | null;
  companyName: string | null;
  website: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedByName: string | null;
  /** The admin's note, sent to the applicant with the decision email. */
  remarks: string | null;
}

export interface RegistrationSubmitResult {
  requestId: string;
  status: 'PENDING';
}

/** The Placenet admin's overview counts. */
export interface AdminStats {
  institutes: number;
  students: number;
  recruiters: number;
  pendingRequests: number;
}

export interface AdminInstituteRow {
  id: string;
  name: string;
  aisheCode: string;
  state: string;
  district: string;
  studentCount: number;
  createdAt: string;
}

export interface AdminRecruiterRow {
  id: string;
  companyName: string;
  email: string;
  username: string | null;
  requestCount: number;
  createdAt: string;
}

/** A skill in an institute's catalogue, as its administrator sees it. */
export interface SkillRecord extends SkillSummary {
  nameKey: string;
  createdAt: string;
  updatedAt: string;
  /** How many student profiles and job roles reference this skill. */
  usageCount: number;
}

/**
 * One student on a role's shortlist. `fullName` and `email` are `null` when the
 * student deleted their account: the row stays for the historical record, but
 * carries no personal details.
 */
export interface ShortlistEntry {
  studentId: string;
  fullName: string | null;
  rollNumber: string | null;
  email: string | null;
  emailNotifications: boolean;
  deleted: boolean;
  status: ShortlistStatus;
  shortlistedAt: string | null;
  dispatchedAt: string | null;
  notificationId: string | null;
  readAt: string | null;
}

/** Everything the candidate review screen needs for one role. */
export interface CandidateListResult {
  role: JobRole;
  request: { id: string; title: string; status: RequestStatus; assessmentInstructions: string | null };
  recruiter: { id: string; name: string | null };
  /** True when the recruiter deleted their account; the role is then read-only. */
  recruiterDeleted: boolean;
  candidates: CandidateEvaluation[];
  /** Students that matched the search and were evaluated in this pass. */
  totalStudents: number;
  eligibleCount: number;
  shortlistCount: number;
  page: number;
  pageSize: number;
  /** True when the search matched more students than one pass can evaluate. */
  truncated: boolean;
  /** The maximum number of students evaluated in one pass. */
  evaluationLimit: number;
}

/** One row of a student's shortlist history, shown on the student detail page. */
export interface StudentShortlistHistoryItem {
  roleId: string;
  roleTitle: string;
  requestId: string;
  requestTitle: string;
  /** `null` once the recruiter's account has been deleted. */
  recruiterName: string | null;
  status: ShortlistStatus;
  shortlistedAt: string | null;
  dispatchedAt: string | null;
  notificationReadAt: string | null;
}

/** The administrator's view of one student. */
export interface InstituteStudentDetail {
  profile: StudentProfile;
  completion: ProfileCompletion;
  shortlistHistory: StudentShortlistHistoryItem[];
  notificationCount: number;
  /** True while the institute has scheduled this student for deletion. */
  pendingDeletion: boolean;
  deletionScheduledAt: string | null;
  /** Who scheduled the removal, and when. Null unless pendingDeletion. */
  deletionRequestedByName: string | null;
  deletionRequestedAt: string | null;
}

export type OnboardingStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

/** One student waiting for (or already given) an institute decision. */
export interface OnboardingRequestSummary {
  id: string;
  fullName: string;
  email: string;
  rollNumber: string;
  status: OnboardingStatus;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  /** The administrator who approved or rejected it, when there was one. */
  decidedByName: string | null;
}

/** Returned when a student submits the join form; no account exists yet. */
export interface OnboardingSubmitResult {
  status: 'PENDING';
  requestId: string;
  expiresAt: string;
}

/** An address the institute has blocked after rejecting a request. */
export interface BannedEmail {
  id: string;
  email: string;
  reason: string | null;
  createdAt: string;
}

/** Returned when a deletion is scheduled instead of performed immediately. */
export interface DeletionScheduleResult {
  deletionScheduledAt: string;
}

/**
 * What a password-reset link points at. A scheduled account must be restored
 * before it can choose a new password.
 */
export interface PasswordResetContext {
  state: 'OK' | 'SCHEDULED' | 'INVALID';
  deletionScheduledAt: string | null;
  role: Role | null;
}

/** A page of a student's notifications, with the unread count for the header. */
export interface NotificationPage extends Paginated<NotificationRecord> {
  unread: number;
}

/** The institute's own settings screen. */
export interface InstituteSettings {
  id: string;
  aisheCode: string;
  name: string;
  state: string;
  district: string;
  website: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  scoreType: ScoreType;
  scoreScale: number | null;
  active: boolean;
}
