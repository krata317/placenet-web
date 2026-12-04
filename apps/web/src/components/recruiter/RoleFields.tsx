import type { FieldErrors, UseFormRegister, UseFormSetValue, UseFormWatch } from 'react-hook-form';
import { Trash2 } from 'lucide-react';
import type { CourseSummary, SkillSummary } from '@placenet/shared';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';
import { CoursePicker } from '@/components/recruiter/CoursePicker';
import { SkillPicker } from '@/components/recruiter/SkillPicker';
import type { RequestFormValues } from '@/pages/recruiter/requestForm';

export const RoleFields = ({
  index,
  register,
  errors,
  watch,
  setValue,
  skills,
  courses,
  onRemove,
  canRemove,
  instituteSelected,
}: {
  index: number;
  register: UseFormRegister<RequestFormValues>;
  errors: FieldErrors<RequestFormValues>;
  watch: UseFormWatch<RequestFormValues>;
  setValue: UseFormSetValue<RequestFormValues>;
  skills: SkillSummary[];
  courses: CourseSummary[];
  onRemove: () => void;
  canRemove: boolean;
  instituteSelected: boolean;
}) => {
  const roleErrors = errors.roles?.[index];
  const base = `roles.${index}` as const;
  const scoreType = watch(`${base}.undergradScoreType`);
  const requiredSkillIds = watch(`${base}.requiredSkillIds`) ?? [];
  const optionalSkillIds = watch(`${base}.optionalSkillIds`) ?? [];
  const skillMode = watch(`${base}.skillMode`);
  const allowedCourseIds = watch(`${base}.allowedCourseIds`) ?? [];
  const femaleOnly = watch(`${base}.femaleOnly`) ?? false;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
      <div className="flex items-start justify-between gap-3 border-b border-border/60 bg-muted/20 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-card text-[11px] font-semibold tabular-nums text-muted-foreground">
            {String(index + 1).padStart(2, '0')}
          </span>
          <div>
            <h3 className="text-[14px] font-semibold text-foreground">Role {index + 1}</h3>
            <p className="text-[12px] text-muted-foreground">Shortlisted on its own.</p>
          </div>
        </div>
        {canRemove ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onRemove}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </Button>
        ) : null}
      </div>

      <div className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Job title" htmlFor={`${base}-title`} error={roleErrors?.title?.message} required>
            <Input
              id={`${base}-title`}
              placeholder="Software Engineer Trainee"
              {...register(`${base}.title`, { required: 'Job title is required' })}
            />
          </Field>
          <Field label="Location" htmlFor={`${base}-location`} error={roleErrors?.location?.message}>
            <Input id={`${base}-location`} placeholder="Bengaluru (hybrid)" {...register(`${base}.location`)} />
          </Field>
          <Field label="Employment type" htmlFor={`${base}-type`} error={roleErrors?.employmentType?.message}>
            <Select id={`${base}-type`} {...register(`${base}.employmentType`)}>
              <option value="">Not specified</option>
              <option value="FULL_TIME">Full time</option>
              <option value="INTERNSHIP">Internship</option>
              <option value="PART_TIME">Part time</option>
              <option value="CONTRACT">Contract</option>
            </Select>
          </Field>
          <Field
            label="Application link"
            htmlFor={`${base}-url`}
            error={roleErrors?.registrationUrl?.message}
            hint="Shown to shortlisted students."
            required
          >
            <Input
              id={`${base}-url`}
              placeholder="https://careers.example.com/apply"
              {...register(`${base}.registrationUrl`, { required: 'An application URL is required' })}
            />
          </Field>
        </div>

        <Field label="Job description" htmlFor={`${base}-description`} error={roleErrors?.description?.message} required>
          <Textarea
            id={`${base}-description`}
            rows={4}
            placeholder="Responsibilities, tech stack, selection process…"
            {...register(`${base}.description`, { required: 'Job description is required' })}
          />
        </Field>

        <div className="border-t border-border/60 pt-5">
          <h4 className="text-[13px] font-semibold text-foreground">Eligibility</h4>
          <p className="text-[12px] text-muted-foreground">Leave anything blank to skip it.</p>
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
          <Checkbox
            className="mt-0.5"
            checked={femaleOnly}
            onChange={(event) => setValue(`${base}.femaleOnly`, event.target.checked, { shouldDirty: true })}
          />
          <span>
            <span className="block text-[13px] font-medium text-foreground">Invite female applicants only</span>
            <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">
              Only students who recorded their gender as female will be eligible for this role.
            </span>
          </span>
        </label>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Class 10 minimum (%)" htmlFor={`${base}-c10`} error={roleErrors?.minClass10Percentage?.message}>
            <Input id={`${base}-c10`} type="number" min={0} max={100} step="0.01" {...register(`${base}.minClass10Percentage`)} />
          </Field>
          <Field label="Class 12 minimum (%)" htmlFor={`${base}-c12`} error={roleErrors?.minClass12Percentage?.message}>
            <Input id={`${base}-c12`} type="number" min={0} max={100} step="0.01" {...register(`${base}.minClass12Percentage`)} />
          </Field>
          <Field label="Active backlogs allowed" htmlFor={`${base}-backlogs`} error={roleErrors?.maxActiveBacklogs?.message}>
            <Input id={`${base}-backlogs`} type="number" min={0} max={60} {...register(`${base}.maxActiveBacklogs`)} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Score type" htmlFor={`${base}-score-type`} error={roleErrors?.undergradScoreType?.message}>
            <Select id={`${base}-score-type`} {...register(`${base}.undergradScoreType`)}>
              <option value="">No minimum</option>
              <option value="PERCENTAGE">Percentage</option>
              <option value="CGPA">CGPA</option>
            </Select>
          </Field>
          <Field
            label={scoreType === 'CGPA' ? 'Minimum CGPA' : 'Minimum percentage'}
            htmlFor={`${base}-score`}
            error={roleErrors?.minUndergradScore?.message}
          >
            <Input
              id={`${base}-score`}
              type="number"
              min={0}
              step="0.01"
              disabled={scoreType === ''}
              {...register(`${base}.minUndergradScore`)}
            />
          </Field>
          {scoreType === 'CGPA' ? (
            <Field label="CGPA scale" htmlFor={`${base}-scale`} error={roleErrors?.undergradScoreScale?.message} hint="e.g. 10 or 4">
              <Input id={`${base}-scale`} type="number" min={1} step="0.1" {...register(`${base}.undergradScoreScale`)} />
            </Field>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Graduation years" htmlFor={`${base}-years`} error={roleErrors?.graduationYears?.message} hint="Comma separated">
            <Input id={`${base}-years`} placeholder="2026, 2027" {...register(`${base}.graduationYears`)} />
          </Field>
          <Field
            label="Experience (months)"
            htmlFor={`${base}-experience`}
            error={roleErrors?.minExperienceMonths?.message}
            hint="Leave blank for freshers"
          >
            <Input id={`${base}-experience`} type="number" min={0} max={600} {...register(`${base}.minExperienceMonths`)} />
          </Field>
        </div>

        <div className="space-y-2.5">
          <div>
            <h4 className="text-[13px] font-semibold text-foreground">Courses</h4>
            <p className="text-[12px] text-muted-foreground">Pick from this institute's course list.</p>
          </div>
          <CoursePicker
            courses={courses}
            selected={allowedCourseIds}
            instituteSelected={instituteSelected}
            onChange={(next) => setValue(`${base}.allowedCourseIds`, next, { shouldDirty: true })}
          />
        </div>

        <div className="border-t border-border/60 pt-5">
          <h4 className="text-[13px] font-semibold text-foreground">Skills</h4>
          <p className="text-[12px] text-muted-foreground">
            {skillMode === 'ALL'
              ? 'Students need every required skill.'
              : 'Students need at least one required skill.'}
          </p>
        </div>

        <Field label="Skill requirement" htmlFor={`${base}-skill-mode`} error={roleErrors?.skillMode?.message}>
          <Select id={`${base}-skill-mode`} {...register(`${base}.skillMode`)}>
            <option value="ALL">All required skills must match</option>
            <option value="ANY">Any one required skill is enough</option>
          </Select>
        </Field>

        <SkillPicker
          skills={skills}
          required={requiredSkillIds}
          optional={optionalSkillIds}
          instituteSelected={instituteSelected}
          onChange={(next) => {
            setValue(`${base}.requiredSkillIds`, next.requiredSkillIds, { shouldDirty: true });
            setValue(`${base}.optionalSkillIds`, next.optionalSkillIds, { shouldDirty: true });
          }}
        />
      </div>
    </div>
  );
};
