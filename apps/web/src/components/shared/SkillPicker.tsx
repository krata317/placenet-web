import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import type { SkillOption } from '@placenet/shared';
import { useSkills } from '@/hooks/useSkills';
import { Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { cn } from '@/lib/utils';

/**
 * A searchable multi-select over the global skill catalogue.
 *
 * It follows the institute picker: a text field with a dropdown, because a
 * native select cannot search 200 entries or show chips. Selected skills are
 * removed with the chip's own button.
 */
export const SkillPicker = ({
  value,
  onChange,
  max = 50,
  id: providedId,
  disabled,
  placeholder = 'Search skills',
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
}) => {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const skills = useSkills();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const byId = useMemo(() => new Map((skills.data ?? []).map((skill) => [skill.id, skill])), [skills.data]);
  const selected = value.map((skillId) => byId.get(skillId)).filter((skill): skill is SkillOption => Boolean(skill));
  const selectedIds = new Set(value);

  const needle = query.trim().toLowerCase();
  const options = (skills.data ?? [])
    .filter((skill) => !selectedIds.has(skill.id))
    .filter((skill) => needle === '' || skill.name.toLowerCase().includes(needle))
    .slice(0, 40);

  const add = (skill: SkillOption) => {
    if (value.length >= max || selectedIds.has(skill.id)) return;
    onChange([...value, skill.id]);
    setQuery('');
  };

  const remove = (skillId: string) => onChange(value.filter((id) => id !== skillId));

  return (
    <div className="space-y-2" ref={containerRef}>
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((skill) => (
            <span
              key={skill.id}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-1 text-[12px] font-medium text-secondary-foreground"
            >
              {skill.name}
              {!disabled ? (
                <button
                  type="button"
                  onClick={() => remove(skill.id)}
                  aria-label={`Remove ${skill.name}`}
                  className="rounded-full p-0.5 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </span>
          ))}
        </div>
      ) : null}

      {!disabled ? (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={id}
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            autoComplete="off"
            value={query}
            placeholder={placeholder}
            disabled={skills.isLoading || value.length >= max}
            className="pl-9"
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && options[0]) {
                event.preventDefault();
                add(options[0]);
              }
              if (event.key === 'Escape') setOpen(false);
            }}
          />
          {skills.isLoading ? (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              <Spinner />
            </span>
          ) : null}
        </div>
      ) : null}

      {open && !disabled ? (
        <div
          id={`${id}-list`}
          role="listbox"
          className="max-h-64 overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-sm"
        >
          {options.length === 0 ? (
            <p className="px-2.5 py-2 text-[13px] text-muted-foreground">
              {needle ? 'No skill matches that search.' : 'Every skill is already selected.'}
            </p>
          ) : (
            options.map((skill) => (
              <button
                key={skill.id}
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => add(skill)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-[13px]',
                  'text-foreground transition-colors hover:bg-secondary',
                )}
              >
                <span>{skill.name}</span>
                <Plus className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            ))
          )}
        </div>
      ) : null}

      {value.length >= max ? (
        <p className="text-[12px] text-muted-foreground">
          <Check className="mr-1 inline h-3 w-3" />
          You have selected the maximum of {max} skills.
        </p>
      ) : null}
    </div>
  );
};
