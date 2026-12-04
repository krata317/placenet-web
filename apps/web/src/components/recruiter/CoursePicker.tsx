import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { CourseSummary } from '@placenet/shared';
import { Checkbox, Input } from '@/components/ui/form';

/**
 * Courses come from the institute the request is addressed to, so the recruiter
 * picks from the same names students see on their profile.
 */
export const CoursePicker = ({
  courses,
  selected,
  onChange,
  instituteSelected = true,
}: {
  courses: CourseSummary[];
  selected: string[];
  onChange: (next: string[]) => void;
  instituteSelected?: boolean;
}) => {
  const [search, setSearch] = useState('');

  const activeCourses = useMemo(() => courses.filter((course) => course.active), [courses]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? activeCourses.filter((course) => course.name.toLowerCase().includes(query)) : activeCourses;
  }, [activeCourses, search]);

  const toggle = (id: string, checked: boolean) => {
    onChange(checked ? [...selected, id] : selected.filter((item) => item !== id));
  };

  if (!instituteSelected) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-5 text-[13px] text-muted-foreground">
        Choose an institute first to pick courses.
      </p>
    );
  }

  if (activeCourses.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-5 text-[13px] text-muted-foreground">
        This institute hasn't added any courses yet. You can still send the role without a course requirement.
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
          placeholder="Search courses"
          className="pl-9"
        />
      </div>

      <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 z-10 border-b border-border bg-muted/90 text-left backdrop-blur">
            <tr>
              <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Course</th>
              <th className="w-24 px-3 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                Eligible
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={2} className="px-4 py-6 text-center text-muted-foreground">
                  No courses match “{search}”.
                </td>
              </tr>
            ) : (
              visible.map((course) => (
                <tr key={course.id} className="bg-card transition-colors hover:bg-muted/30">
                  <td className="px-4 py-2">{course.name}</td>
                  <td className="px-3 py-2 text-center">
                    <Checkbox
                      checked={selected.includes(course.id)}
                      onChange={(event) => toggle(course.id, event.target.checked)}
                      aria-label={`${course.name} eligible`}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-[12px] text-muted-foreground">
        {selected.length === 0
          ? 'No course filter — students from every course are eligible.'
          : `${selected.length} ${selected.length === 1 ? 'course' : 'courses'} selected.`}
      </p>
    </div>
  );
};
