import { useState } from 'react';
import type { EducationLevel } from '@placenet/shared';
import { errorMessage } from '@/lib/api';
import { useStudentProfile } from '@/hooks/useStudent';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/segmented';
import { PersonalDetailsForm } from '@/components/student/PersonalDetailsForm';
import { EducationForm } from '@/components/student/EducationForm';
import { SkillsForm } from '@/components/student/SkillsForm';
import { ExperienceSection } from '@/components/student/ExperienceSection';

const tabs = [
  { value: 'personal', label: 'Personal' },
  { value: 'academics', label: 'Academics' },
  { value: 'skills', label: 'Skills' },
  { value: 'experience', label: 'Experience' },
] as const;

type TabValue = (typeof tabs)[number]['value'];

const educationSections: { level: EducationLevel; title: string; description: string }[] = [
  { level: 'CLASS_10', title: 'Class 10', description: 'Board, year and result.' },
  { level: 'CLASS_12', title: 'Class 12', description: 'Board, stream, year and result.' },
  { level: 'UNDERGRAD', title: 'Undergraduate', description: 'Degree, branch, institution and score.' },
  { level: 'POSTGRAD', title: 'Postgraduate', description: 'Only if you have a postgraduate qualification.' },
];

export const StudentProfilePage = () => {
  const [tab, setTab] = useState<TabValue>('personal');
  const profile = useStudentProfile();

  if (profile.isLoading) return <LoadingState label="Loading your profile" />;
  if (profile.isError) return <ErrorState message={errorMessage(profile.error)} onRetry={() => profile.refetch()} />;
  if (!profile.data) return <LoadingState label="Loading your profile" />;

  const data = profile.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your profile"
        description="This is what placement teams see when they review candidates."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{data.rollNumber}</Badge>
            <Badge variant="info">
              {data.skills.length} {data.skills.length === 1 ? 'skill' : 'skills'}
            </Badge>
          </div>
        }
      />

      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <Segmented value={tab} options={tabs} onChange={setTab} />
      </div>

      {tab === 'personal' ? (
        <Card>
          <CardHeader>
            <CardTitle>Personal details</CardTitle>
          </CardHeader>
          <CardContent>
            <PersonalDetailsForm profile={data} />
          </CardContent>
        </Card>
      ) : null}

      {tab === 'academics' ? (
        <div className="space-y-4">
          {educationSections.map((section) => (
            <Card key={section.level}>
              <CardHeader>
                <CardTitle>{section.title}</CardTitle>
                <p className="text-[13px] text-muted-foreground">{section.description}</p>
              </CardHeader>
              <CardContent>
                <EducationForm level={section.level} record={data.education.find((item) => item.level === section.level) ?? null} />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {tab === 'skills' ? (
        <Card>
          <CardHeader>
            <CardTitle>Skills</CardTitle>
            <p className="text-[13px] text-muted-foreground">
              Pick from your institute's list so your profile lines up with how recruiters search.
            </p>
          </CardHeader>
          <CardContent>
            <SkillsForm profile={data} />
          </CardContent>
        </Card>
      ) : null}

      {tab === 'experience' ? (
        <Card>
          <CardHeader>
            <CardTitle>Experience</CardTitle>
            <p className="text-[13px] text-muted-foreground">Internships, projects and part-time work.</p>
          </CardHeader>
          <CardContent>
            <ExperienceSection profile={data} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
};
