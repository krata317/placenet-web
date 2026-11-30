import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { SkillSummary } from '@placenet/shared';
import { Checkbox, Input } from '@/components/ui/form';

export const SkillPicker = ({
  skills,
  required,
  optional,
  onChange,
  instituteSelected = true,
}: {
  skills: SkillSummary[];
  required: string[];
  optional: string[];
  onChange: (next: { requiredSkillIds: string[]; optionalSkillIds: string[] }) => void;
  instituteSelected?: boolean;
}) => {
  const [search, setSearch] = useState('');

  const activeSkills = useMemo(() => skills.filter((skill) => skill.active), [skills]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? activeSkills.filter((skill) => skill.name.toLowerCase().includes(query)) : activeSkills;
  }, [activeSkills, search]);

  const setRequired = (id: string, checked: boolean) => {
    if (checked) {
      onChange({ requiredSkillIds: [...required, id], optionalSkillIds: optional.filter((item) => item !== id) });
      return;
    }
    onChange({ requiredSkillIds: required.filter((item) => item !== id), optionalSkillIds: optional });
  };

  const setOptional = (id: string, checked: boolean) => {
    if (checked) {
      onChange({ requiredSkillIds: required.filter((item) => item !== id), optionalSkillIds: [...optional, id] });
      return;
    }
    onChange({ requiredSkillIds: required, optionalSkillIds: optional.filter((item) => item !== id) });
  };

  if (!instituteSelected) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-5 text-[13px] text-muted-foreground">
        Choose an institute first to pick skills.
      </p>
    );
  }

  if (activeSkills.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-5 text-[13px] text-muted-foreground">
        This institute hasn't added any skills yet. You can still send the role without skill requirements.
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search skills"
          className="pl-9"
        />
      </div>

      <div className="max-h-60 overflow-y-auto rounded-xl border border-border">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 z-10 border-b border-border bg-muted/90 text-left backdrop-blur">
            <tr>
              <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Skill</th>
              <th className="w-24 px-3 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                Required
              </th>
              <th className="w-24 px-3 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                Preferred
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-muted-foreground">
                  No skills match “{search}”.
                </td>
              </tr>
            ) : (
              visible.map((skill) => (
                <tr key={skill.id} className="bg-card transition-colors hover:bg-muted/30">
                  <td className="px-4 py-2">{skill.name}</td>
                  <td className="px-3 py-2 text-center">
                    <Checkbox
                      checked={required.includes(skill.id)}
                      onChange={(event) => setRequired(skill.id, event.target.checked)}
                      aria-label={`${skill.name} required`}
                    />
                  </td>
                  <td className="px-3 py-2 text-center">
                    <Checkbox
                      checked={optional.includes(skill.id)}
                      onChange={(event) => setOptional(skill.id, event.target.checked)}
                      aria-label={`${skill.name} preferred`}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-[12px] text-muted-foreground">
        {required.length} required · {optional.length} preferred. Preferred skills are a nice-to-have, not a filter.
      </p>
    </div>
  );
};
