import type {
  CandidateEvaluation,
  EducationRecord,
  EligibilityCheck,
  ExperienceRecord,
  Gender,
  JobCriteria,
  ScoreType,
} from '@placenet/shared';
import { formatMonths, totalExperienceMonths } from '../lib/dates';

export interface EvaluationProfile {
  id: string;
  fullName: string;
  email: string;
  gender: Gender | null;
  education: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: { id: string; name: string }[];
}

const findEducation = (education: EducationRecord[], level: EducationRecord['level']): EducationRecord | null =>
  education.find((item) => item.level === level) ?? null;

const formatScore = (type: ScoreType | null, value: number | null, scale: number | null): string => {
  if (value === null) return 'Not provided';
  if (type === 'CGPA') return scale ? `${value} / ${scale} CGPA` : `${value} CGPA`;
  if (type === 'PERCENTAGE') return `${value}%`;
  return String(value);
};

const pass = (key: string, label: string, requirement: string, observed: string, detail: string | null = null): EligibilityCheck => ({
  key,
  label,
  status: 'PASS',
  requirement,
  observed,
  detail,
});

const fail = (key: string, label: string, requirement: string, observed: string, detail: string): EligibilityCheck => ({
  key,
  label,
  status: 'FAIL',
  requirement,
  observed,
  detail,
});

const missing = (key: string, label: string, requirement: string, observed: string, detail: string): EligibilityCheck => ({
  key,
  label,
  status: 'MISSING',
  requirement,
  observed,
  detail,
});

const skipped = (key: string, label: string): EligibilityCheck => ({
  key,
  label,
  status: 'SKIPPED',
  requirement: 'Not required for this role',
  observed: '—',
  detail: null,
});

export function evaluateCandidate(
  student: EvaluationProfile,
  criteria: JobCriteria,
  skillNames: Map<string, string>,
  courseNames: Map<string, string> = new Map(),
): CandidateEvaluation {
  const checks: EligibilityCheck[] = [];
  const class10 = findEducation(student.education, 'CLASS_10');
  const class12 = findEducation(student.education, 'CLASS_12');
  // The ongoing course is the student's main course: it carries the score,
  // graduation year and backlog count every eligibility rule reads.
  const ongoing = findEducation(student.education, 'ONGOING');
  const minor = findEducation(student.education, 'MINOR');
  const experienceMonths = totalExperienceMonths(student.experiences);

  if (criteria.minClass10Percentage === null) {
    checks.push(skipped('class10', 'Class 10 percentage'));
  } else {
    const requirement = `At least ${criteria.minClass10Percentage}%`;
    if (!class10 || class10.scoreValue === null) {
      checks.push(missing('class10', 'Class 10 percentage', requirement, 'Not provided', 'Add your Class 10 percentage to your profile to be considered.'));
    } else if (class10.scoreValue >= criteria.minClass10Percentage) {
      checks.push(pass('class10', 'Class 10 percentage', requirement, `${class10.scoreValue}%`));
    } else {
      checks.push(
        fail('class10', 'Class 10 percentage', requirement, `${class10.scoreValue}%`, `Class 10 percentage is below the required ${criteria.minClass10Percentage}%.`),
      );
    }
  }

  if (criteria.minClass12Percentage === null) {
    checks.push(skipped('class12', 'Class 12 percentage'));
  } else {
    const requirement = `At least ${criteria.minClass12Percentage}%`;
    if (!class12 || class12.scoreValue === null) {
      checks.push(missing('class12', 'Class 12 percentage', requirement, 'Not provided', 'Add your Class 12 percentage to your profile to be considered.'));
    } else if (class12.scoreValue >= criteria.minClass12Percentage) {
      checks.push(pass('class12', 'Class 12 percentage', requirement, `${class12.scoreValue}%`));
    } else {
      checks.push(
        fail('class12', 'Class 12 percentage', requirement, `${class12.scoreValue}%`, `Class 12 percentage is below the required ${criteria.minClass12Percentage}%.`),
      );
    }
  }

  const requiredType = criteria.courseScoreType;
  const requiredValue = criteria.minCourseScore;

  if (requiredType === null || requiredValue === null) {
    checks.push(skipped('courseScore', 'Course score'));
  } else {
    const requirement = `At least ${formatScore(requiredType, requiredValue, criteria.courseScoreScale)}`;
    if (!ongoing || ongoing.scoreValue === null) {
      checks.push(missing('courseScore', 'Course score', requirement, 'Not provided', 'Add your course score to your profile to be considered.'));
    } else if (ongoing.scoreType !== requiredType) {
      checks.push(
        missing(
          'courseScore',
          'Course score',
          requirement,
          formatScore(ongoing.scoreType, ongoing.scoreValue, ongoing.scoreScale),
          `The recruiter asks for a ${requiredType === 'CGPA' ? 'CGPA' : 'percentage'} but your profile records a ${
            ongoing.scoreType === 'CGPA' ? 'CGPA' : 'percentage'
          }. The portal does not convert between score types, so this cannot be verified.`,
        ),
      );
    } else if (requiredType === 'CGPA' && ongoing.scoreScale !== criteria.courseScoreScale) {
      checks.push(
        missing(
          'courseScore',
          'Course score',
          requirement,
          formatScore(ongoing.scoreType, ongoing.scoreValue, ongoing.scoreScale),
          `Your CGPA is recorded on a ${ongoing.scoreScale ?? 'unknown'}-point scale and the recruiter asks for a ${
            criteria.courseScoreScale ?? 'unknown'
          }-point scale. CGPA scales are not converted automatically.`,
        ),
      );
    } else if (ongoing.scoreValue >= requiredValue) {
      checks.push(pass('courseScore', 'Course score', requirement, formatScore(ongoing.scoreType, ongoing.scoreValue, ongoing.scoreScale)));
    } else {
      checks.push(
        fail(
          'courseScore',
          'Course score',
          requirement,
          formatScore(ongoing.scoreType, ongoing.scoreValue, ongoing.scoreScale),
          `Course score is below the required ${formatScore(requiredType, requiredValue, criteria.courseScoreScale)}.`,
        ),
      );
    }
  }

  if (criteria.allowedCourseIds.length === 0) {
    checks.push(skipped('course', 'Course'));
  } else {
    const requirement = `One of: ${criteria.allowedCourseIds.map((id) => courseNames.get(id) ?? id).join(', ')}`;
    if (!ongoing || !ongoing.courseId) {
      checks.push(
        missing('course', 'Course', requirement, 'Not provided', 'Add your course to your profile to be considered.'),
      );
    } else {
      const observed = ongoing.courseName ?? courseNames.get(ongoing.courseId) ?? 'Unknown course';
      if (criteria.allowedCourseIds.includes(ongoing.courseId)) {
        checks.push(pass('course', 'Course', requirement, observed));
      } else {
        checks.push(fail('course', 'Course', requirement, observed, `Your course (${observed}) is not in the list of eligible courses.`));
      }
    }
  }

  if (!criteria.femaleOnly) {
    checks.push(skipped('gender', 'Gender'));
  } else {
    const requirement = 'Female applicants only';
    if (student.gender === null) {
      checks.push(
        missing('gender', 'Gender', requirement, 'Not provided', 'Add your gender to your profile to be considered.'),
      );
    } else if (student.gender === 'FEMALE') {
      checks.push(pass('gender', 'Gender', requirement, 'Female'));
    } else {
      checks.push(fail('gender', 'Gender', requirement, 'Not female', 'This role invites female applicants only.'));
    }
  }

  if (criteria.graduationYears.length === 0) {
    checks.push(skipped('graduationYear', 'Graduation year'));
  } else {
    const requirement = `One of: ${criteria.graduationYears.join(', ')}`;
    if (!ongoing || ongoing.passingYear === null) {
      checks.push(
        missing('graduationYear', 'Graduation year', requirement, 'Not provided', 'Add your expected graduation year to your profile to be considered.'),
      );
    } else if (criteria.graduationYears.includes(ongoing.passingYear)) {
      checks.push(pass('graduationYear', 'Graduation year', requirement, String(ongoing.passingYear)));
    } else {
      checks.push(
        fail('graduationYear', 'Graduation year', requirement, String(ongoing.passingYear), `Your graduation year (${ongoing.passingYear}) is not eligible for this role.`),
      );
    }
  }

  if (criteria.maxActiveBacklogs === null) {
    checks.push(skipped('backlogs', 'Active backlogs'));
  } else {
    const requirement = `At most ${criteria.maxActiveBacklogs}`;
    if (!ongoing || ongoing.activeBacklogs === null) {
      checks.push(
        missing('backlogs', 'Active backlogs', requirement, 'Not provided', 'Record your active backlog count (enter 0 if you have none) to be considered.'),
      );
    } else if (ongoing.activeBacklogs <= criteria.maxActiveBacklogs) {
      checks.push(pass('backlogs', 'Active backlogs', requirement, String(ongoing.activeBacklogs)));
    } else {
      checks.push(
        fail(
          'backlogs',
          'Active backlogs',
          requirement,
          String(ongoing.activeBacklogs),
          `You have ${ongoing.activeBacklogs} active backlog(s); the role allows at most ${criteria.maxActiveBacklogs}.`,
        ),
      );
    }
  }

  if (criteria.minExperienceMonths === null) {
    checks.push(skipped('experience', 'Experience'));
  } else {
    const requirement = `At least ${formatMonths(criteria.minExperienceMonths)}`;
    if (experienceMonths >= criteria.minExperienceMonths) {
      checks.push(pass('experience', 'Experience', requirement, formatMonths(experienceMonths)));
    } else {
      checks.push(
        fail('experience', 'Experience', requirement, formatMonths(experienceMonths), `You have ${formatMonths(experienceMonths)} of recorded experience; ${formatMonths(criteria.minExperienceMonths)} is required.`),
      );
    }
  }

  const requiredNames = criteria.requiredSkillIds.map((id) => skillNames.get(id) ?? id);
  const studentSkillIds = new Set(student.skills.map((skill) => skill.id));

  const matchedRequired = criteria.requiredSkillIds.filter((id) => studentSkillIds.has(id));
  const missingRequired = criteria.requiredSkillIds.filter((id) => !studentSkillIds.has(id));
  const matchedOptional = criteria.optionalSkillIds.filter((id) => studentSkillIds.has(id));

  const matchedSkills = [...matchedRequired, ...matchedOptional].map((id) => skillNames.get(id) ?? id);
  const missingSkills = missingRequired.map((id) => skillNames.get(id) ?? id);

  if (criteria.requiredSkillIds.length === 0) {
    checks.push(skipped('skills', 'Skills'));
  } else {
    const requirement =
      criteria.skillMode === 'ALL'
        ? `All of: ${requiredNames.join(', ')}`
        : `Any of: ${requiredNames.join(', ')}`;

    if (criteria.skillMode === 'ALL') {
      if (missingRequired.length === 0) {
        checks.push(pass('skills', 'Skills', requirement, `All ${requiredNames.length} required skill(s) present`));
      } else {
        checks.push(
          fail('skills', 'Skills', requirement, `${matchedRequired.length}/${requiredNames.length} matched`, `Missing required skill(s): ${missingSkills.join(', ')}.`),
        );
      }
    } else if (matchedRequired.length > 0) {
      checks.push(pass('skills', 'Skills', requirement, `${matchedRequired.length} matching skill(s)`));
    } else {
      checks.push(
        fail('skills', 'Skills', requirement, 'No matching skills', `None of the required skills are on your profile (${requiredNames.join(', ')}).`),
      );
    }
  }

  const eligible = checks.every((item) => item.status === 'PASS' || item.status === 'SKIPPED');
  const reasons = checks
    .filter((item) => item.status === 'FAIL' || item.status === 'MISSING')
    .map((item) => item.detail ?? `${item.label}: ${item.observed}`);

  return {
    studentId: student.id,
    fullName: student.fullName,
    email: student.email,
    eligible,
    checks,
    matchedSkills,
    missingSkills,
    reasons,
    ongoing: ongoing
      ? {
          courseName: ongoing.courseName ?? (ongoing.courseId ? courseNames.get(ongoing.courseId) ?? null : null),
          passingYear: ongoing.passingYear,
          scoreType: ongoing.scoreType,
          scoreValue: ongoing.scoreValue,
          scoreScale: ongoing.scoreScale,
          activeBacklogs: ongoing.activeBacklogs,
        }
      : null,
    minorCourseName: minor?.courseName ?? null,
    class10Percentage: class10?.scoreValue ?? null,
    class12Percentage: class12?.scoreValue ?? null,
    experienceMonths,
    skills: student.skills.map((skill) => skill.name),
    shortlistStatus: null,
  };
}

export const buildSkillNameMap = (skills: { id: string; name: string }[]): Map<string, string> =>
  new Map(skills.map((skill) => [skill.id, skill.name]));

export const buildCourseNameMap = (courses: { id: string; name: string }[]): Map<string, string> =>
  new Map(courses.map((course) => [course.id, course.name]));
