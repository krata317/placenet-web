import { z } from 'zod';
import type { JobCriteria } from './types';

export const CURRENT_YEAR = new Date().getFullYear();
export const MIN_YEAR = 1950;
export const MAX_YEAR = CURRENT_YEAR + 10;

export const emailSchema = z
  .string({ required_error: 'Email is required' })
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email must be at most 254 characters')
  .email('Enter a valid email address')
  .transform((value) => value.toLowerCase());

export const passwordSchema = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters');

export const nameSchema = z
  .string({ required_error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(120, 'Name must be at most 120 characters');

export const requiredText = (label: string, max = 200) =>
  z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} must be at most ${max} characters`);

export const optionalText = (label: string, max = 200) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().max(max, `${label} must be at most ${max} characters`).nullable().optional(),
  );

export const httpUrlSchema = z
  .string({ required_error: 'URL is required' })
  .trim()
  .min(1, 'URL is required')
  .max(500, 'URL must be at most 500 characters')
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Enter a full URL starting with http:// or https://');

export const optionalHttpUrlSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  httpUrlSchema.nullable().optional(),
);

const blankToNull = (value: unknown) => {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
};

export const nullableNumber = (min: number, max: number, label: string) =>
  z.preprocess(
    blankToNull,
    z.coerce
      .number({ invalid_type_error: `${label} must be a number` })
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`)
      .nullable(),
  );

export const requiredNumber = (min: number, max: number, label: string) =>
  z.coerce
    .number({ required_error: `${label} is required`, invalid_type_error: `${label} must be a number` })
    .min(min, `${label} must be at least ${min}`)
    .max(max, `${label} must be at most ${max}`);

export const passingYearSchema = requiredNumber(MIN_YEAR, MAX_YEAR, 'Passing year').int('Passing year must be a whole year');

// ---------------------------------------------------------------------------
// Accounts and sign-in
// ---------------------------------------------------------------------------

export const roleSchema = z.enum(['STUDENT', 'RECRUITER', 'INSTITUTE_ADMIN', 'PLACENET_ADMIN']);

/**
 * Sign-in accepts an email address or a username. Students only have an email;
 * institute administrators and recruiters also choose a username.
 */
export const loginSchema = z.object({
  identifier: z
    .string({ required_error: 'Email or username is required' })
    .trim()
    .min(1, 'Email or username is required')
    .max(254, 'Email or username is too long'),
  password: z.string().min(1, 'Password is required'),
  role: roleSchema.optional(),
  // "Remember me": a longer idle window (SESSION_REMEMBER_DAYS instead of
  // SESSION_TTL_MINUTES). Both windows slide while the app is in use.
  rememberMe: z.boolean().optional(),
});

export const usernameSchema = z
  .string({ required_error: 'Username is required' })
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(32, 'Username must be at most 32 characters')
  .regex(/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])$/, 'Use lowercase letters, numbers, dots, underscores or hyphens');

/** AISHE codes look like "C-6560" or "U-0456"; the server normalises the rest. */
export const aisheCodeSchema = z
  .string({ required_error: 'AISHE code is required' })
  .trim()
  .min(3, 'AISHE code is required')
  .max(20, 'AISHE code is too long')
  .transform((value) => value.toUpperCase().replace(/\s+/g, ''))
  .refine((value) => /^[A-Z]-?\d{1,6}$/.test(value), 'Enter a valid AISHE code, for example C-6560');

/**
 * Company names are compared after trimming, collapsing repeated whitespace and
 * lower-casing. Punctuation is preserved, so "Acme Pvt. Ltd." and "Acme Pvt Ltd"
 * are treated as different names.
 */
export const normalizeCompanyName = (value: string): string => value.trim().replace(/\s+/g, ' ');

export const companyNameKey = (value: string): string => normalizeCompanyName(value).toLowerCase();

/** Roll numbers are compared without case or spacing, so "CS/21/004" and "cs21 004" collide. */
export const rollNumberKey = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, '');

export const companyNameSchema = z
  .string({ required_error: 'Company name is required' })
  .trim()
  .min(2, 'Company name must be at least 2 characters')
  .max(160, 'Company name must be at most 160 characters')
  .transform(normalizeCompanyName);

// ---------------------------------------------------------------------------
// Registration: create an account, verify the mailbox, then ask to be let in
// ---------------------------------------------------------------------------

export const instituteRegisterStartSchema = z.object({
  aisheCode: aisheCodeSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const recruiterRegisterStartSchema = z.object({
  companyName: companyNameSchema,
  // The brief asks for it: it is how the Placenet team checks the company.
  website: httpUrlSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const otpVerifySchema = z.object({
  pendingId: z.string({ required_error: 'Missing registration reference' }).trim().min(1, 'Missing registration reference'),
  code: z
    .string({ required_error: 'Enter the 6-digit code' })
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code from the email'),
});

export const resendOtpSchema = z.object({
  pendingId: z.string({ required_error: 'Missing registration reference' }).trim().min(1, 'Missing registration reference'),
});

/** Sent after the mailbox is verified, with the description the admin will read. */
export const registrationRequestSchema = z.object({
  token: z.string().trim().min(20, 'This registration is not valid'),
  description: optionalText('Description', 1000),
});

export const registrationDecisionSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT'], {
    errorMap: () => ({ message: 'Choose approve or reject' }),
  }),
  remarks: optionalText('Remarks', 1000),
});

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
  // The account type is required so a reset can never land on a different
  // account that happens to share the same email address.
  role: roleSchema,
});

export const passwordResetCompleteSchema = z.object({
  token: z.string().trim().min(20, 'This reset link is not valid'),
  password: passwordSchema,
});

// ---------------------------------------------------------------------------
// Student registration
// ---------------------------------------------------------------------------

export const rollNumberSchema = z
  .string({ required_error: 'Institute registration number is required' })
  .trim()
  .min(1, 'Institute registration number is required')
  .max(40, 'Institute registration number must be at most 40 characters')
  .regex(/^[A-Za-z0-9][A-Za-z0-9/_.-]*$/, 'Use letters, numbers, dots, slashes, underscores or hyphens');

/**
 * Onboarding asks for a binary choice because eligibility for a women-only
 * role depends on it. The wider set stays available on the profile, where the
 * student can change their mind later.
 */
export const onboardingGenderSchema = z.enum(['MALE', 'FEMALE'], {
  errorMap: (issue) => ({ message: issue.code === 'invalid_type' ? 'Select your gender' : 'Select male or female' }),
});

/**
 * A student joins by naming their institute and their own details. Everything
 * else — gender, resume, courses, academic record — is collected in the
 * one-time setup that follows approval.
 */
export const studentOnboardingSchema = z.object({
  fullName: nameSchema,
  rollNumber: rollNumberSchema,
  email: emailSchema,
  password: passwordSchema,
  instituteId: z.string({ required_error: 'Select your institute' }).trim().min(1, 'Select your institute'),
});

/** An institute's decision on one onboarding request. */
export const onboardingDecisionSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT'], {
    errorMap: () => ({ message: 'Choose approve or reject' }),
  }),
  note: optionalText('Note', 500),
  /** Rejecting does not block the address unless this is set. */
  block: z.boolean().optional().default(false),
});

export const profileUpdateSchema = z.object({
  fullName: nameSchema,
  dateOfBirth: optionalText('Date of birth', 10),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'], {
    errorMap: () => ({ message: 'Select your gender' }),
  }),
  phone: optionalText('Phone number', 30),
  city: optionalText('City', 80),
  state: optionalText('State', 80),
  linkedin: optionalHttpUrlSchema,
  github: optionalHttpUrlSchema,
  portfolio: optionalHttpUrlSchema,
  // Required, because it is collected during setup and recruiters rely on it.
  resumeUrl: httpUrlSchema,
});

export const notificationPreferenceSchema = z.object({
  emailNotifications: z.boolean({ required_error: 'Choose whether to receive optional emails' }),
});

/**
 * Confirms a self-service account deletion. The account is always taken from the
 * session, never from the body, so this payload cannot name somebody else.
 */
export const deleteAccountSchema = z.object({
  password: z.string({ required_error: 'Enter your password to confirm' }).min(1, 'Enter your password to confirm'),
  confirm: z.literal('DELETE', {
    errorMap: () => ({ message: 'Type DELETE in capitals to confirm' }),
  }),
});

/** The institute removes a student: same proof as deleting your own account. */
export const removeStudentSchema = deleteAccountSchema;

/** Correcting a registration number, before or after approval. */
export const rollNumberUpdateSchema = z.object({ rollNumber: rollNumberSchema });

export const instituteProfileSchema = z.object({
  website: optionalHttpUrlSchema,
  contactEmail: z.preprocess(blankToNull, emailSchema.nullable()),
  contactPhone: optionalText('Contact phone', 30),
});

export const recruiterProfileSchema = z.object({
  companyName: companyNameSchema,
  website: optionalHttpUrlSchema,
  contactPersonName: nameSchema,
  contactPhone: requiredText('Contact phone', 30),
  description: optionalText('Company description', 2000),
});

// ---------------------------------------------------------------------------
// Student profile records
// ---------------------------------------------------------------------------

export const class10Schema = z.object({
  board: requiredText('Board', 120),
  passingYear: passingYearSchema,
  scoreValue: requiredNumber(0, 100, 'Percentage'),
});

export const class12Schema = z.object({
  board: requiredText('Board', 120),
  stream: requiredText('Stream', 80),
  passingYear: passingYearSchema,
  scoreValue: requiredNumber(0, 100, 'Percentage'),
});

/**
 * The score, year and backlog block shared by the ongoing and the minor course.
 * The score system itself (percentage or CGPA) belongs to the institute, so it
 * is applied by the server rather than chosen per record.
 */
const courseScoreFields = {
  passingYear: passingYearSchema,
  scoreValue: requiredNumber(0, 1000, 'Score'),
  activeBacklogs: requiredNumber(0, 60, 'Active backlogs').int('Active backlogs must be a whole number'),
};

export const ongoingSchema = z.object({
  courseId: z.string({ required_error: 'Choose your course' }).trim().min(1, 'Choose your course'),
  ...courseScoreFields,
});

export const minorSchema = ongoingSchema;

export const courseNameSchema = z
  .string({ required_error: 'Course name is required' })
  .trim()
  .min(2, 'Course name must be at least 2 characters')
  .max(120, 'Course name must be at most 120 characters');

// ---------------------------------------------------------------------------
// One-time setup after approval
// ---------------------------------------------------------------------------

export const instituteSetupSchema = z
  .object({
    fullName: nameSchema,
    username: usernameSchema,
    contactPhone: optionalText('Contact phone', 30),
    website: optionalHttpUrlSchema,
    scoreType: z.enum(['PERCENTAGE', 'CGPA'], {
      errorMap: () => ({ message: 'Choose how your institute scores courses' }),
    }),
    scoreScale: nullableNumber(1, 100, 'CGPA scale'),
    // The form edits a list of rows; only the name is kept.
    courses: z
      .array(z.object({ name: courseNameSchema }))
      .min(1, 'Add at least one course')
      .max(40, 'Add at most 40 courses'),
  })
  .superRefine((data, ctx) => {
    if (data.scoreType === 'CGPA' && data.scoreScale === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scoreScale'], message: 'Choose the CGPA scale your institute uses' });
    }
  });

export const recruiterSetupSchema = z.object({
  username: usernameSchema,
  contactPersonName: optionalText('Contact person', 120),
  contactPhone: optionalText('Contact phone', 30),
  description: optionalText('Company description', 2000),
});

export const studentSetupSchema = z
  .object({
    gender: onboardingGenderSchema,
    resumeUrl: httpUrlSchema,
    courseId: z.string({ required_error: 'Choose your course' }).trim().min(1, 'Choose your course'),
    minorCourseId: z.preprocess(blankToNull, z.string().trim().min(1).nullable()),
    class10: class10Schema,
    class12: class12Schema,
    course: z.object(courseScoreFields),
    minor: z.object(courseScoreFields).nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.minorCourseId && data.minorCourseId === data.courseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minorCourseId'],
        message: 'Your minor course must be different from your main course',
      });
    }
    if (data.minorCourseId && !data.minor) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minor'],
        message: 'Enter the score, year and backlogs for your minor course',
      });
    }
  });

/** `YYYY-MM` with a real calendar month. */
const monthString = (label: string) =>
  z
    .string({ required_error: `${label} is required` })
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM with a month between 01 and 12');

export const experienceSchema = z
  .object({
    organization: requiredText('Organization', 160),
    jobTitle: requiredText('Job title', 120),
    startDate: monthString('Start date'),
    endDate: z.preprocess(blankToNull, monthString('End date').nullable()),
    isCurrent: z.boolean().default(false),
    description: optionalText('Description', 2000),
  })
  .superRefine((data, ctx) => {
    if (!data.isCurrent && !data.endDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'Provide an end date or mark the role as current' });
    }
    if (data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'End date cannot be before the start date' });
    }
  });

export const skillSelectionSchema = z.object({
  skillIds: z.array(z.string().min(1)).max(60, 'Select at most 60 skills'),
});

// ---------------------------------------------------------------------------
// Hiring requests
// ---------------------------------------------------------------------------

export const jobCriteriaSchema = z
  .object({
    minClass10Percentage: nullableNumber(0, 100, 'Minimum Class 10 percentage'),
    minClass12Percentage: nullableNumber(0, 100, 'Minimum Class 12 percentage'),
    // The score system is the institute's, not the recruiter's: the server
    // fills these two in from the institute the request is addressed to.
    courseScoreType: z.preprocess(blankToNull, z.enum(['PERCENTAGE', 'CGPA']).nullable()),
    minCourseScore: nullableNumber(0, 1000, 'Minimum course score'),
    courseScoreScale: nullableNumber(1, 100, 'Course score scale'),
    allowedCourseIds: z.array(z.string().min(1)).max(60).default([]),
    graduationYears: z.array(z.coerce.number().int().min(MIN_YEAR).max(MAX_YEAR)).max(15).default([]),
    maxActiveBacklogs: nullableNumber(0, 60, 'Maximum active backlogs'),
    minExperienceMonths: nullableNumber(0, 600, 'Minimum experience'),
    skillMode: z.enum(['ALL', 'ANY']).default('ALL'),
    requiredSkillIds: z.array(z.string().min(1)).max(30).default([]),
    optionalSkillIds: z.array(z.string().min(1)).max(30).default([]),
    femaleOnly: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.courseScoreType === 'CGPA' && data.courseScoreScale === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['courseScoreScale'], message: 'A CGPA scale is required' });
    }
    if (data.courseScoreType === 'PERCENTAGE' && data.minCourseScore !== null && data.minCourseScore > 100) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['minCourseScore'], message: 'A percentage cannot exceed 100' });
    }
    if (
      data.courseScoreType === 'CGPA' &&
      data.courseScoreScale !== null &&
      data.minCourseScore !== null &&
      data.minCourseScore > data.courseScoreScale
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minCourseScore'],
        message: `Minimum CGPA cannot exceed the ${data.courseScoreScale}-point scale`,
      });
    }
    const overlap = data.requiredSkillIds.filter((id) => data.optionalSkillIds.includes(id));
    if (overlap.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['optionalSkillIds'],
        message: 'A skill cannot be both required and preferred',
      });
    }
  });

export const jobRoleSchema = z.object({
  title: requiredText('Job title', 140),
  description: requiredText('Job description', 5000),
  location: optionalText('Location', 160),
  employmentType: z.preprocess(blankToNull, z.enum(['FULL_TIME', 'INTERNSHIP', 'PART_TIME', 'CONTRACT']).nullable()),
  registrationUrl: httpUrlSchema,
  criteria: jobCriteriaSchema,
});

export const hiringRequestSchema = z.object({
  title: requiredText('Request title', 160),
  assessmentInstructions: optionalText('Assessment instructions', 2000),
  roles: z.array(jobRoleSchema).min(1, 'Add at least one job role').max(10, 'A request can contain at most 10 roles'),
});

/** A new request must name the institute it is addressed to. */
export const hiringRequestCreateSchema = hiringRequestSchema.extend({
  instituteId: z.string({ required_error: 'Choose the institute this request is for' }).trim().min(1, 'Choose the institute this request is for'),
  submit: z.boolean().default(false),
});

/** Editing an existing request cannot move it to another institute. */
export const hiringRequestUpdateSchema = hiringRequestSchema.extend({
  submit: z.boolean().default(false),
});

export const reviewDecisionSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'REQUEST_CHANGES']),
  note: optionalText('Note', 1000),
});

export const shortlistSchema = z.object({
  studentIds: z.array(z.string().min(1)).max(500),
});

export const dispatchSchema = z.object({
  studentIds: z.array(z.string().min(1)).min(1, 'Select at least one student').max(500),
  message: optionalText('Message', 2000),
});

export const skillCreateSchema = z.object({
  name: z
    .string({ required_error: 'Skill name is required' })
    .trim()
    .min(2, 'Skill name must be at least 2 characters')
    .max(60, 'Skill name must be at most 60 characters'),
});

export const skillUpdateSchema = z.object({
  name: z.string().trim().min(2, 'Skill name must be at least 2 characters').max(60, 'Skill name must be at most 60 characters').optional(),
  active: z.boolean().optional(),
});

export const courseCreateSchema = z.object({
  name: courseNameSchema,
});

export const courseUpdateSchema = z.object({
  name: z.string().trim().min(2, 'Course name must be at least 2 characters').max(120, 'Course name must be at most 120 characters').optional(),
  active: z.boolean().optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const emptyCriteria = (): JobCriteria => ({
  minClass10Percentage: null,
  minClass12Percentage: null,
  courseScoreType: null,
  minCourseScore: null,
  courseScoreScale: null,
  allowedCourseIds: [],
  graduationYears: [],
  maxActiveBacklogs: null,
  minExperienceMonths: null,
  skillMode: 'ALL',
  requiredSkillIds: [],
  optionalSkillIds: [],
  femaleOnly: false,
});
