import { describe, expect, it } from 'vitest';
import {
  class10Schema,
  dispatchSchema,
  emailSchema,
  experienceSchema,
  httpUrlSchema,
  jobCriteriaSchema,
  passwordSchema,
  ongoingSchema,
  reviewDecisionSchema,
  studentSetupSchema,
} from '@placenet/shared';

/** Collects the field paths that failed validation, for readable assertions. */
const errorPaths = (result: { success: boolean; error?: { issues: { path: (string | number)[] }[] } }): string[] =>
  result.success || !result.error ? [] : result.error.issues.map((issue) => issue.path.join('.'));

describe('emailSchema', () => {
  it('normalises the address to lower case and trims it', () => {
    const result = emailSchema.safeParse('  Asha.Verma@Example.EDU  ');

    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('asha.verma@example.edu');
  });

  it('rejects a malformed address', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
  });
});

describe('passwordSchema', () => {
  it('rejects passwords shorter than 8 characters', () => {
    expect(passwordSchema.safeParse('short').success).toBe(false);
  });

  it('accepts an 8 character password', () => {
    expect(passwordSchema.safeParse('12345678').success).toBe(true);
  });

  it('rejects passwords longer than 72 characters (bcrypt truncation limit)', () => {
    expect(passwordSchema.safeParse('a'.repeat(73)).success).toBe(false);
  });
});

describe('httpUrlSchema', () => {
  it('accepts http and https URLs', () => {
    expect(httpUrlSchema.safeParse('https://careers.example.com/apply').success).toBe(true);
    expect(httpUrlSchema.safeParse('http://careers.example.com/apply').success).toBe(true);
  });

  it('rejects non-http protocols and relative paths', () => {
    expect(httpUrlSchema.safeParse('javascript:alert(1)').success).toBe(false);
    expect(httpUrlSchema.safeParse('ftp://example.com').success).toBe(false);
    expect(httpUrlSchema.safeParse('/apply/here').success).toBe(false);
    expect(httpUrlSchema.safeParse('example.com').success).toBe(false);
  });
});

describe('ongoingSchema', () => {
  const base = { courseId: 'crs_cs', passingYear: 2026, activeBacklogs: 0 };

  it('accepts a score inside the allowed range', () => {
    expect(ongoingSchema.safeParse({ ...base, scoreValue: 82 }).success).toBe(true);
  });

  it('accepts a score above 100 at the schema level, because CGPA is valid there', () => {
    // The institute's own system decides whether 82 is a percentage or a CGPA;
    // the service rejects a percentage above 100 with the institute's scale.
    expect(ongoingSchema.safeParse({ ...base, scoreValue: 120 }).success).toBe(true);
  });

  it('rejects an absurd score', () => {
    const result = ongoingSchema.safeParse({ ...base, scoreValue: 1001 });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('scoreValue');
  });

  it('requires a course', () => {
    const result = ongoingSchema.safeParse({ ...base, courseId: '', scoreValue: 82 });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('courseId');
  });

  it('requires a whole-number backlog count', () => {
    const result = ongoingSchema.safeParse({ ...base, scoreValue: 82, activeBacklogs: 1.5 });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('activeBacklogs');
  });

  it('ignores unknown keys so the UI can post a wider form payload', () => {
    const result = ongoingSchema.safeParse({ ...base, scoreValue: 82, confirmPassword: 'irrelevant' });

    expect(result.success).toBe(true);
  });
});

describe('studentSetupSchema', () => {
  const base = {
    gender: 'FEMALE',
    resumeUrl: 'https://example.com/resume.pdf',
    courseId: 'crs_cs',
    minorCourseId: null,
    class10: { board: 'CBSE', passingYear: 2020, scoreValue: 88 },
    class12: { board: 'CBSE', stream: 'Science', passingYear: 2022, scoreValue: 84 },
    course: { scoreValue: 8.4, passingYear: 2026, activeBacklogs: 0 },
    minor: null,
  };

  it('accepts a complete setup without a minor course', () => {
    expect(studentSetupSchema.safeParse(base).success).toBe(true);
  });

  it('requires the minor details when a minor course is chosen', () => {
    const result = studentSetupSchema.safeParse({ ...base, minorCourseId: 'crs_math' });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('minor');
  });

  it('refuses a minor course that is the same as the main course', () => {
    const result = studentSetupSchema.safeParse({
      ...base,
      minorCourseId: 'crs_cs',
      minor: { scoreValue: 7.5, passingYear: 2026, activeBacklogs: 0 },
    });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('minorCourseId');
  });
});

describe('class10Schema', () => {
  it('requires a board and a passing year', () => {
    const result = class10Schema.safeParse({ board: '', passingYear: 2018, scoreValue: 88 });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('board');
  });

  it('rejects a percentage above 100', () => {
    expect(class10Schema.safeParse({ board: 'CBSE', passingYear: 2018, scoreValue: 101 }).success).toBe(false);
  });
});

describe('experienceSchema', () => {
  const base = { organization: 'Acme', jobTitle: 'Intern', startDate: '2023-01' };

  it('requires an end date when the role is not current', () => {
    const result = experienceSchema.safeParse({ ...base, endDate: null, isCurrent: false });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('endDate');
  });

  it('accepts an open-ended role when marked as current', () => {
    expect(experienceSchema.safeParse({ ...base, endDate: null, isCurrent: true }).success).toBe(true);
  });

  it('rejects an end date earlier than the start date', () => {
    const result = experienceSchema.safeParse({ ...base, endDate: '2022-12', isCurrent: false });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('endDate');
  });

  it('rejects a malformed month', () => {
    expect(experienceSchema.safeParse({ ...base, startDate: '2023-13', endDate: '2023-14', isCurrent: false }).success).toBe(false);
  });
});

describe('jobCriteriaSchema', () => {
  it('applies sensible defaults for an otherwise empty criteria payload', () => {
    const result = jobCriteriaSchema.safeParse({});

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.skillMode).toBe('ALL');
      expect(result.data.allowedCourseIds).toEqual([]);
      expect(result.data.femaleOnly).toBe(false);
      expect(result.data.minClass10Percentage).toBeNull();
    }
  });

  it('accepts a minimum score without a type, because the institute supplies it', () => {
    const result = jobCriteriaSchema.safeParse({ minCourseScore: 70 });

    expect(result.success).toBe(true);
  });

  it('rejects a CGPA requirement without a scale', () => {
    const result = jobCriteriaSchema.safeParse({ courseScoreType: 'CGPA', minCourseScore: 7 });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('courseScoreScale');
  });

  it('rejects a minimum CGPA larger than the scale', () => {
    const result = jobCriteriaSchema.safeParse({ courseScoreType: 'CGPA', minCourseScore: 9, courseScoreScale: 4 });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('minCourseScore');
  });

  it('rejects a percentage requirement above 100', () => {
    const result = jobCriteriaSchema.safeParse({ courseScoreType: 'PERCENTAGE', minCourseScore: 120 });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('minCourseScore');
  });

  it('rejects a skill listed as both required and preferred', () => {
    const result = jobCriteriaSchema.safeParse({ requiredSkillIds: ['sk_1'], optionalSkillIds: ['sk_1'] });

    expect(result.success).toBe(false);
    expect(errorPaths(result)).toContain('optionalSkillIds');
  });
});

describe('dispatchSchema', () => {
  it('requires at least one selected student', () => {
    expect(dispatchSchema.safeParse({ studentIds: [] }).success).toBe(false);
    expect(dispatchSchema.safeParse({ studentIds: ['stu_1'] }).success).toBe(true);
  });
});

describe('reviewDecisionSchema', () => {
  it('accepts only the three review actions', () => {
    expect(reviewDecisionSchema.safeParse({ action: 'APPROVE' }).success).toBe(true);
    expect(reviewDecisionSchema.safeParse({ action: 'DELETE' }).success).toBe(false);
  });
});
