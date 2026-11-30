import type { JobCriteria, SkillSummary } from '@placenet/shared';
import { employmentTypeLabel, formatMonths } from '@/lib/utils';

const rows = (criteria: JobCriteria, nameOf: (id: string) => string) => {
  const list: { label: string; value: string }[] = [];

  if (criteria.minClass10Percentage !== null) list.push({ label: 'Class 10', value: `${criteria.minClass10Percentage}%` });
  if (criteria.minClass12Percentage !== null) list.push({ label: 'Class 12', value: `${criteria.minClass12Percentage}%` });
  if (criteria.undergradScoreType !== null && criteria.minUndergradScore !== null) {
    list.push({
      label: 'Undergraduate score',
      value:
        criteria.undergradScoreType === 'CGPA'
          ? `${criteria.minUndergradScore} / ${criteria.undergradScoreScale ?? '?'} CGPA`
          : `${criteria.minUndergradScore}%`,
    });
  }
  if (criteria.allowedDegrees.length > 0) list.push({ label: 'Degrees', value: criteria.allowedDegrees.join(', ') });
  if (criteria.allowedBranches.length > 0) list.push({ label: 'Branches', value: criteria.allowedBranches.join(', ') });
  if (criteria.graduationYears.length > 0) list.push({ label: 'Graduation year', value: criteria.graduationYears.join(', ') });
  if (criteria.maxActiveBacklogs !== null) list.push({ label: 'Backlogs allowed', value: String(criteria.maxActiveBacklogs) });
  if (criteria.minExperienceMonths !== null) list.push({ label: 'Experience', value: formatMonths(criteria.minExperienceMonths) });
  if (criteria.requiredSkillIds.length > 0) {
    list.push({
      label: criteria.skillMode === 'ALL' ? 'Skills required' : 'Skills, any one',
      value: criteria.requiredSkillIds.map(nameOf).join(', '),
    });
  }
  if (criteria.optionalSkillIds.length > 0) {
    list.push({ label: 'Preferred skills', value: criteria.optionalSkillIds.map(nameOf).join(', ') });
  }
  return list;
};

export const CriteriaSummary = ({ criteria, skills }: { criteria: JobCriteria; skills: SkillSummary[] }) => {
  const nameOf = (id: string) => skills.find((skill) => skill.id === id)?.name ?? 'Unknown skill';
  const items = rows(criteria, nameOf);

  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border bg-muted/40 px-3.5 py-3 text-[13px] text-muted-foreground">
        Open to every student.
      </p>
    );
  }

  return (
    <dl className="divide-y divide-border/60">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0 sm:flex-row sm:justify-between sm:gap-6">
          <dt className="text-[12px] text-muted-foreground">{item.label}</dt>
          <dd className="text-[13px] font-medium text-foreground sm:text-right">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
};

export const RoleMeta = ({ location, employmentType }: { location: string | null; employmentType: string | null }) => (
  <p className="text-[12px] text-muted-foreground">
    {[location, employmentTypeLabel(employmentType)].filter((value) => value && value !== '—').join(' · ')}
  </p>
);
