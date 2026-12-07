export type Role = 'STUDENT' | 'RECRUITER' | 'INSTITUTE_ADMIN' | 'PLACENET_ADMIN';

/** Why an account is scheduled for deletion. */
export type DeletionSource = 'SELF' | 'INSTITUTE' | 'INSTITUTE_CLOSED';

/**
 * An institute is the tenant boundary: its administrator, students, hiring
 * requests and announcements all belong to exactly one institute. The name,
 * state and district are authoritative copies of the AISHE dataset.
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

/**
 * A request is active until it is rejected or closed. `CHANGES_REQUESTED` stays
 * active: the recruiter still has to send it back.
 */
export type RequestStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED' | 'CLOSED';

export type RequestGroup = 'ACTIVE' | 'CLOSED';

export type EmploymentType = 'FULL_TIME' | 'INTERNSHIP' | 'PART_TIME' | 'CONTRACT';

export type EligibilityCheckStatus = 'PASS' | 'FAIL' | 'MISSING' | 'SKIPPED';

export type ShortlistStatus = 'NONE' | 'DRAFT' | 'DISPATCHED';

export type RegistrationType = 'INSTITUTE' | 'RECRUITER';

/** Who opened a channel. A request always has one of each. */
export type ChannelKind = 'RECRUITER_INSTITUTE' | 'INSTITUTE_STUDENTS';

/**
 * `SYSTEM` covers everything the platform writes by itself. The closure kinds
 * are the handshake: one side asks, the other answers.
 */
export type AnnouncementKind =
  | 'MANUAL'
  | 'SYSTEM'
  | 'CLOSURE_REQUEST'
  | 'CLOSURE_APPROVED'
  | 'CLOSURE_DECLINED';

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

/**
 * A blacklist set by the placement cell. While it is in force the student is
 * ineligible for every shortlist, whatever their academics. An expired
 * blacklist is not returned, so the field is null once the date has passed.
 */
export interface StudentBlacklist {
  until: string;
  reason: string | null;
}

/** One skill from the global catalogue, as a picker shows it. */
export interface SkillOption {
  id: string;
  name: string;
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
  /** How many student profiles and requests reference this course. */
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
  skills: SkillOption[];
  /** Set while the placement cell has barred this student from shortlists. */
  blacklist: StudentBlacklist | null;
}

/**
 * The academic bar for a request. Skills are collected separately: they never
 * filter the shortlist, they only describe the fit to the student.
 */
export interface JobCriteria {
  minClass10Percentage: number | null;
  minClass12Percentage: number | null;
  /** Always the institute's own scoring system; filled in by the server. */
  courseScoreType: ScoreType | null;
  minCourseScore: number | null;
  courseScoreScale: number | null;
  /** Course ids from the institute's own catalogue. Empty means any course. */
  allowedCourseIds: string[];
  /** Expected graduation years. Empty means any year. */
  graduationYears: number[];
  maxActiveBacklogs: number | null;
  /**
   * When true, only students whose recorded gender is female are eligible.
   * Kept alongside the academic bar: it is a deliberate hiring constraint, not
   * a skill filter.
   */
  femaleOnly: boolean;
}

/** A channel as it appears inside a request: who is in it, and how much is unread. */
export interface ChannelRef {
  id: string;
  kind: ChannelKind;
  /** Messages this account has not opened yet. */
  unread: number;
  lastMessageAt: string | null;
  /** Closed channels are read-only and disappear 90 days after closure. */
  closedAt: string | null;
}

/**
 * One hiring request. It is a single job: one title, one set of academic
 * criteria, one skill list, one shortlist and one chat with students.
 */
export interface HiringRequest {
  id: string;
  title: string;
  description: string;
  location: string | null;
  employmentType: EmploymentType | null;
  registrationUrl: string;
  assessmentInstructions: string | null;
  criteria: JobCriteria;
  /** The skills the recruiter is looking for. Used for the student's fit score only. */
  skills: SkillOption[];
  status: RequestStatus;
  /** The recruiter who sent it. */
  recruiterId: string;
  /** `null` once the recruiter's account has been deleted. */
  recruiterName: string | null;
  recruiterDeleted: boolean;
  instituteId: string;
  /** `null` once the institute's account has been deleted. */
  instituteName: string | null;
  instituteDeleted: boolean;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  /** Set once the request is closed (either by rejection or by agreement). */
  closedAt: string | null;
  /** Who asked to close it, while the other side has not answered yet. */
  closureRequestedBy: 'RECRUITER' | 'INSTITUTE' | null;
  closureRequestedAt: string | null;
  shortlistCount: number;
  dispatchedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Only the channels this viewer belongs to. */
  channels: ChannelRef[];
}

/** A student's view of a request they were shortlisted for. */
export interface StudentRequest extends HiringRequest {
  /** Skills the recruiter asked for, with the ones this student has marked. */
  skillMatch: {
    skills: { id: string; name: string; matched: boolean }[];
    matched: number;
    total: number;
    /** 0-100, or null when the request asks for no specific skills. */
    percent: number | null;
  };
}

/** One announcement in a channel. `system` messages have no author. */
export interface Announcement {
  id: string;
  kind: AnnouncementKind;
  body: string;
  /** Null for messages the platform wrote. */
  senderId: string | null;
  senderName: string | null;
  senderRole: Role | null;
  createdAt: string;
}

/** The request header above a conversation. */
export interface ChannelContext {
  id: string;
  kind: ChannelKind;
  requestId: string;
  requestTitle: string;
  requestStatus: RequestStatus;
  recruiterName: string | null;
  instituteName: string | null;
  closedAt: string | null;
  /** True when this account may write: members only, and only while open. */
  canPost: boolean;
  /** Set while a closure is waiting for an answer. */
  closureRequestedBy: 'RECRUITER' | 'INSTITUTE' | null;
  /** The side the viewer is on, so the UI knows whether they can answer a closure. */
  viewerSide: 'RECRUITER' | 'INSTITUTE' | 'STUDENT';
}

export interface ChannelThread {
  channel: ChannelContext;
  messages: Announcement[];
  /** Older messages exist beyond the page that was returned. */
  hasMore: boolean;
}

/** A candidate on the shortlist page, evaluated on academics only. */
export interface ShortlistCandidate {
  studentId: string;
  fullName: string;
  rollNumber: string;
  email: string;
  eligible: boolean;
  checks: EligibilityCheck[];
  reasons: string[];
  ongoing: {
    courseName: string | null;
    passingYear: number | null;
    scoreType: ScoreType | null;
    scoreValue: number | null;
    scoreScale: number | null;
    activeBacklogs: number | null;
  } | null;
  class10Percentage: number | null;
  class12Percentage: number | null;
  /** Set while the placement cell has barred this student from shortlists. */
  blacklistedUntil: string | null;
  /** How many of the request's skills this student has, for context only. */
  matchedSkills: number;
  totalSkills: number;
  shortlisted: boolean;
  dispatched: boolean;
}

export interface ShortlistPage {
  request: HiringRequest;
  candidates: ShortlistCandidate[];
  eligibleCount: number;
  shortlistedCount: number;
  dispatchedCount: number;
  totalStudents: number;
}

export interface EligibilityCheck {
  key: string;
  label: string;
  status: EligibilityCheckStatus;
  requirement: string;
  observed: string;
  detail: string | null;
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
  /** True when this account must enter an emailed code after the password. */
  twoFactorEnabled: boolean;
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
  unreadAnnouncements: number;
  /** Requests the student was shortlisted for and that are still open. */
  activeRequests: number;
  /** Closed requests whose chat is still readable (90-day window). */
  closedRequests: number;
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
  courses: number;
  requestsAwaitingReview: number;
  approvedRequests: number;
  activeRequests: number;
  unreadAnnouncements: number;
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
  /** The moment an unanswered request is rejected automatically. */
  expiresAt: string;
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

/**
 * One student on a request's shortlist. `fullName` and `email` are `null` when
 * the student deleted their account: the row stays for the historical record,
 * but carries no personal details.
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
}

/** One row of a student's shortlist history, shown on the student detail page. */
export interface StudentShortlistHistoryItem {
  requestId: string;
  requestTitle: string;
  /** `null` once the recruiter's account has been deleted. */
  recruiterName: string | null;
  status: ShortlistStatus;
  shortlistedAt: string | null;
  dispatchedAt: string | null;
}

/** The administrator's view of one student. */
export interface InstituteStudentDetail {
  profile: StudentProfile;
  completion: ProfileCompletion;
  shortlistHistory: StudentShortlistHistoryItem[];
  shortlistCount: number;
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

/**
 * The result of a correct password. An account with two-factor enabled gets a
 * challenge instead of a session; the code goes to its mailbox.
 */
export type LoginResult =
  | { status: 'OK'; user: AuthUser }
  | { status: 'OTP_REQUIRED'; challengeId: string; email: string; expiresAt: string };

/** The two-factor toggle on the settings page. */
export interface TwoFactorSetting {
  twoFactorEnabled: boolean;
  /** False when the server cannot send email, so the switch is refused. */
  available: boolean;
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
