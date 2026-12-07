import { describe, expect, it } from 'vitest';
import { emptyCriteria } from '@placenet/shared';
import type { EducationRecord, JobCriteria, ScoreType } from '@placenet/shared';
import { evaluateCandidate, type EvaluationProfile } from '../../src/services/eligibility.service';

const education = (overrides: Partial<EducationRecord> & Pick<EducationRecord, 'level'>): EducationRecord => ({
  id: `edu_${overrides.level}`,
  board: null,
  stream: null,
  courseId: null,
  courseName: null,
  passingYear: null,
  scoreType: 'PERCENTAGE' as ScoreType,
  scoreValue: null,
  scoreScale: null,
  activeBacklogs: null,
  ...overrides,
});

const student = (overrides: Partial<EvaluationProfile> = {}): EvaluationProfile => ({
  id: 'stu_1',
  fullName: 'Asha Verma',
  email: 'asha@example.edu',
  gender: 'FEMALE',
  education: [],
  skills: [],
  blacklistedUntil: null,
  ...overrides,
});

const criteria = (overrides: Partial<JobCriteria> = {}): JobCriteria => ({ ...emptyCriteria(), ...overrides });

const checkFor = (result: ReturnType<typeof evaluateCandidate>, key: string) => {
  const found = result.checks.find((item) => item.key === key);
  if (!found) throw new Error(`No check produced for key "${key}"`);
  return found;
};

const complete = (): EvaluationProfile =>
  student({
    education: [
      education({ level: 'CLASS_10', scoreValue: 88 }),
      education({ level: 'CLASS_12', scoreValue: 84 }),
      education({
        level: 'ONGOING',
        courseId: 'crs_1',
        courseName: 'B.Tech Computer Science',
        passingYear: 2026,
        scoreValue: 8.4,
        scoreType: 'CGPA',
        scoreScale: 10,
        activeBacklogs: 0,
      }),
    ],
    skills: [
      { id: 'skl_js', name: 'JavaScript' },
      { id: 'skl_sql', name: 'SQL' },
    ],
  });

describe('evaluateCandidate — baseline', () => {
  it('marks a candidate with no criteria as eligible and skips every check', () => {
    const result = evaluateCandidate(student(), criteria());

    expect(result.eligible).toBe(true);
    expect(result.reasons).toEqual([]);
    expect(result.checks.every((item) => item.status === 'SKIPPED')).toBe(true);
  });

  it('covers the blacklist plus every academic rule and gender, so the page shows the full picture', () => {
    const result = evaluateCandidate(complete(), criteria({ femaleOnly: true }), new Map([['crs_1', 'B.Tech Computer Science']]));

    expect(result.checks.map((item) => item.key)).toEqual([
      'blacklist',
      'class10',
      'class12',
      'courseScore',
      'course',
      'gender',
      'graduationYear',
      'backlogs',
    ]);
  });

  it('is ineligible while the placement cell has blacklisted the student', () => {
    const result = evaluateCandidate(student({ blacklistedUntil: '2027-03-31' }), criteria());

    const check = checkFor(result, 'blacklist');
    expect(check.status).toBe('FAIL');
    expect(check.observed).toBe('Until 2027-03-31');
    expect(result.eligible).toBe(false);
    expect(result.blacklistedUntil).toBe('2027-03-31');
    // The reason is the first thing a reader sees.
    expect(result.reasons[0]).toContain('2027-03-31');
  });

  it('passes the blacklist check when no blacklist is in force', () => {
    const result = evaluateCandidate(student(), criteria());

    expect(checkFor(result, 'blacklist').status).toBe('SKIPPED');
    expect(result.eligible).toBe(true);
  });

  it('never produces a skills check: skills do not filter a shortlist', () => {
    const result = evaluateCandidate(complete(), criteria(), new Map(), ['skl_js', 'skl_go']);

    expect(result.checks.some((item) => item.key === 'skills')).toBe(false);
    expect(result.eligible).toBe(true);
  });
});

describe('evaluateCandidate — academic rules', () => {
  it('fails a student below the Class 10 bar', () => {
    const result = evaluateCandidate(
      student({ education: [education({ level: 'CLASS_10', scoreValue: 55 })] }),
      criteria({ minClass10Percentage: 60 }),
    );

    expect(checkFor(result, 'class10').status).toBe('FAIL');
    expect(result.eligible).toBe(false);
  });

  it('passes a Class 12 record and reports a missing one as missing', () => {
    expect(checkFor(evaluateCandidate(complete(), criteria({ minClass12Percentage: 60 })), 'class12').status).toBe('PASS');
    expect(checkFor(evaluateCandidate(student(), criteria({ minClass12Percentage: 60 })), 'class12').status).toBe('MISSING');
  });

  it('fails a course score below the minimum', () => {
    const result = evaluateCandidate(complete(), criteria({ courseScoreType: 'CGPA', minCourseScore: 9, courseScoreScale: 10 }));

    expect(checkFor(result, 'courseScore').status).toBe('FAIL');
  });

  it('cannot compare a CGPA against a percentage requirement', () => {
    const result = evaluateCandidate(complete(), criteria({ courseScoreType: 'PERCENTAGE', minCourseScore: 70 }));

    expect(checkFor(result, 'courseScore').status).toBe('MISSING');
    expect(checkFor(result, 'courseScore').detail).toMatch(/does not convert/i);
  });

  it('cannot compare two different CGPA scales', () => {
    const result = evaluateCandidate(complete(), criteria({ courseScoreType: 'CGPA', minCourseScore: 7, courseScoreScale: 4 }));

    expect(checkFor(result, 'courseScore').status).toBe('MISSING');
    expect(checkFor(result, 'courseScore').detail).toMatch(/scales are not converted/i);
  });

  it('fails a course outside the allowed list', () => {
    const names = new Map([['crs_1', 'B.Tech Computer Science']]);
    const result = evaluateCandidate(complete(), criteria({ allowedCourseIds: ['crs_2'] }), names);

    expect(checkFor(result, 'course').status).toBe('FAIL');
  });

  it('fails a graduation year outside the list', () => {
    const result = evaluateCandidate(complete(), criteria({ graduationYears: [2025] }));

    expect(checkFor(result, 'graduationYear').status).toBe('FAIL');
  });

  it('fails a student over the backlog limit', () => {
    const withBacklog = complete();
    withBacklog.education = withBacklog.education.map((record) =>
      record.level === 'ONGOING' ? { ...record, activeBacklogs: 3 } : record,
    );

    const result = evaluateCandidate(withBacklog, criteria({ maxActiveBacklogs: 1 }));

    expect(checkFor(result, 'backlogs').status).toBe('FAIL');
  });

  it('treats a missing ongoing course as missing, not as a failure', () => {
    const result = evaluateCandidate(student(), criteria({ minCourseScore: 70, courseScoreType: 'PERCENTAGE' }));

    expect(checkFor(result, 'courseScore').status).toBe('MISSING');
    expect(result.ongoing).toBeNull();
  });
});

describe('evaluateCandidate — female-only requests', () => {
  it('passes a female candidate', () => {
    const result = evaluateCandidate(student({ gender: 'FEMALE' }), criteria({ femaleOnly: true }));

    expect(checkFor(result, 'gender').status).toBe('PASS');
    expect(result.eligible).toBe(true);
  });

  it('fails a candidate who is not female', () => {
    const result = evaluateCandidate(student({ gender: 'MALE' }), criteria({ femaleOnly: true }));

    expect(checkFor(result, 'gender').status).toBe('FAIL');
    expect(result.eligible).toBe(false);
    expect(result.reasons.join(' ')).toMatch(/female applicants only/i);
  });

  it('marks an unknown gender as missing', () => {
    const result = evaluateCandidate(student({ gender: null }), criteria({ femaleOnly: true }));

    expect(checkFor(result, 'gender').status).toBe('MISSING');
  });

  it('skips the gender check when the request is open to everyone', () => {
    const result = evaluateCandidate(student({ gender: 'MALE' }), criteria());

    expect(checkFor(result, 'gender').status).toBe('SKIPPED');
    expect(result.eligible).toBe(true);
  });
});

describe('evaluateCandidate — skill comparison', () => {
  it('counts the requested skills the student has, without changing eligibility', () => {
    const result = evaluateCandidate(complete(), criteria(), new Map(), ['skl_js', 'skl_sql', 'skl_go']);

    expect(result.matchedSkills).toBe(2);
    expect(result.totalSkills).toBe(3);
    expect(result.eligible).toBe(true);
  });

  it('reports zero when the request asks for no skills', () => {
    const result = evaluateCandidate(complete(), criteria());

    expect(result.matchedSkills).toBe(0);
    expect(result.totalSkills).toBe(0);
  });

  it('does not fail a student who has none of the requested skills', () => {
    const result = evaluateCandidate(complete(), criteria(), new Map(), ['skl_go', 'skl_rust']);

    expect(result.matchedSkills).toBe(0);
    expect(result.eligible).toBe(true);
  });
});
