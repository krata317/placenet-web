import type { HiringRequest, JobCriteria } from '@placenet/shared';

/** The editor's flat shape: one job, so no nested role array. */
export interface RequestFormValues {
  title: string;
  description: string;
  location: string;
  employmentType: string;
  registrationUrl: string;
  assessmentInstructions: string;
  minClass10Percentage: string;
  minClass12Percentage: string;
  minCourseScore: string;
  allowedCourseIds: string[];
  graduationYears: string;
  maxActiveBacklogs: string;
  femaleOnly: boolean;
  skillIds: string[];
}

const numToText = (value: number | null): string => (value === null || value === undefined ? '' : String(value));

export const emptyRequest = (): RequestFormValues => ({
  title: '',
  description: '',
  location: '',
  employmentType: '',
  registrationUrl: '',
  assessmentInstructions: '',
  minClass10Percentage: '',
  minClass12Percentage: '',
  minCourseScore: '',
  allowedCourseIds: [],
  graduationYears: '',
  maxActiveBacklogs: '',
  femaleOnly: false,
  skillIds: [],
});

const criteriaToValues = (criteria: JobCriteria) => ({
  minClass10Percentage: numToText(criteria.minClass10Percentage),
  minClass12Percentage: numToText(criteria.minClass12Percentage),
  minCourseScore: numToText(criteria.minCourseScore),
  allowedCourseIds: [...criteria.allowedCourseIds],
  graduationYears: criteria.graduationYears.join(', '),
  maxActiveBacklogs: numToText(criteria.maxActiveBacklogs),
  femaleOnly: criteria.femaleOnly,
});

export const requestToValues = (request: HiringRequest): RequestFormValues => ({
  title: request.title,
  description: request.description,
  location: request.location ?? '',
  employmentType: request.employmentType ?? '',
  registrationUrl: request.registrationUrl,
  assessmentInstructions: request.assessmentInstructions ?? '',
  ...criteriaToValues(request.criteria),
  skillIds: request.skills.map((skill) => skill.id),
});

const splitList = (value: string): string[] =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

const numberOrNull = (value: string): number | null => {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
};

export const valuesToPayload = (values: RequestFormValues) => ({
  title: values.title,
  description: values.description,
  location: values.location.trim() === '' ? null : values.location,
  employmentType: values.employmentType === '' ? null : values.employmentType,
  registrationUrl: values.registrationUrl,
  assessmentInstructions: values.assessmentInstructions.trim() === '' ? null : values.assessmentInstructions,
  skillIds: values.skillIds,
  criteria: {
    minClass10Percentage: numberOrNull(values.minClass10Percentage),
    minClass12Percentage: numberOrNull(values.minClass12Percentage),
    // The score system belongs to the institute; the server fills it in.
    courseScoreType: null,
    courseScoreScale: null,
    minCourseScore: numberOrNull(values.minCourseScore),
    allowedCourseIds: values.allowedCourseIds,
    graduationYears: splitList(values.graduationYears)
      .map((item) => Number(item))
      .filter((item) => Number.isFinite(item)),
    maxActiveBacklogs: numberOrNull(values.maxActiveBacklogs),
    femaleOnly: values.femaleOnly,
  },
});
