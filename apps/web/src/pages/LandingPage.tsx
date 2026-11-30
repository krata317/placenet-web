import { motion } from 'framer-motion';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  ClipboardCheck,
  GraduationCap,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Reveal } from '@/components/shared/Reveal';
import { dashboardPathFor, useCurrentUser } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

const audiences = [
  {
    icon: GraduationCap,
    title: 'Students',
    line: 'One profile, always current.',
    body: 'Keep your academics, skills and experience in one place — and hear about every role you are shortlisted for.',
    points: ['Guided profile sections', 'Live eligibility feedback', 'Notifications you can trust'],
    to: '/onboarding',
    cta: 'Create a student account',
  },
  {
    icon: Building2,
    title: 'Recruiters',
    line: 'Every campus, one workspace.',
    body: 'Send a structured request to as many institutes as you like and follow each one from review to shortlist.',
    points: ['Reusable role templates', 'Clear review status', 'Shortlists with context'],
    to: '/register/recruiter',
    cta: 'Register as a recruiter',
  },
  {
    icon: ShieldCheck,
    title: 'Institutes',
    line: 'A placement cell that runs itself.',
    body: 'Review requests, compare eligible students side by side and dispatch a final list with a complete record.',
    points: ['Verified institute profile', 'Eligibility at a glance', 'Decisions on record'],
    to: '/register/institute',
    cta: 'Register your institute',
  },
];

const steps = [
  {
    title: 'Verified',
    body: 'Institutes are matched to the official directory. Recruiters confirm a company mailbox. Students join with a code from their placement cell, and the team approves each request.',
  },
  {
    title: 'Requested',
    body: 'A recruiter picks the institutes and roles, with the criteria that actually matter — degree, branch, scores, backlogs.',
  },
  {
    title: 'Reviewed',
    body: 'The placement cell approves, asks for changes, or declines. Every decision is dated and attributed.',
  },
  {
    title: 'Shortlisted',
    body: 'Eligible students are compared side by side. The final list is dispatched once, and students are notified.',
  },
];

const verification = [
  { icon: ShieldCheck, label: 'Institutes', body: 'Matched to the official AISHE directory.' },
  { icon: Building2, label: 'Recruiters', body: 'Confirmed through a company email address.' },
  { icon: Users, label: 'Students', body: 'Invited with a code issued by their own placement cell.' },
];

export const LandingPage = () => {
  const { user, isLoading } = useCurrentUser();

  if (!isLoading && user) {
    return <Navigate to={dashboardPathFor(user.role)} replace />;
  }

  return (
    <div className="overflow-hidden">
      {/* Hero */}
      <section className="relative isolate">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="grid-bg absolute inset-0 opacity-70" aria-hidden />
          <div className="glow absolute inset-x-0 top-0 h-[520px]" aria-hidden />
        </div>

        <div className="mx-auto w-full max-w-6xl px-4 pb-14 pt-16 text-center sm:px-6 lg:pb-20 lg:pt-24">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="flex justify-center"
          >
            <Badge variant="outline" className="gap-2 border-border/80 bg-card/70 py-1 pl-2 pr-3 backdrop-blur">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />
              <span className="text-[12px] font-medium text-foreground">Built for campus hiring</span>
            </Badge>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto mt-7 max-w-3xl text-[40px] font-semibold leading-[0.98] tracking-[-0.045em] text-foreground sm:text-[56px] lg:text-[68px]"
          >
            Placement season,
            <br />
            run with <span className="font-display font-normal italic text-muted-foreground">clarity</span>.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto mt-6 max-w-xl text-[15px] leading-relaxed text-muted-foreground sm:text-base"
          >
            One shared place for students, recruiters and placement teams — from the first request to the final
            shortlist.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
          >
            <Link to="/register/institute" className={cn(buttonVariants({ size: 'lg' }), 'w-full sm:w-auto')}>
              Register your institute
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/login"
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'w-full sm:w-auto')}
            >
              Sign in
            </Link>
          </motion.div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="mt-4 text-[12px] text-muted-foreground"
          >
            Students and recruiters can create an account in minutes.
          </motion.p>
        </div>

        {/* Product illustration */}
        <motion.div
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.26, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6 lg:pb-24"
        >
          <div className="absolute inset-x-10 top-6 -z-10 h-56 rounded-[40px] bg-primary/20 blur-3xl" aria-hidden />

          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-lift">
            <div className="flex items-center gap-2 border-b border-border/70 bg-muted/40 px-5 py-3">
              <span className="h-2.5 w-2.5 rounded-full bg-destructive/40" />
              <span className="h-2.5 w-2.5 rounded-full bg-warning/40" />
              <span className="h-2.5 w-2.5 rounded-full bg-success/40" />
              <p className="ml-3 text-[11px] font-medium text-muted-foreground">Hiring request · Software Engineer</p>
              <Badge variant="warning" className="ml-auto">
                In review
              </Badge>
            </div>

            <div className="grid gap-0 sm:grid-cols-[1.15fr_0.85fr]">
              <div className="space-y-4 border-b border-border/70 p-6 sm:border-b-0 sm:border-r">
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Role brief
                  </p>
                  <p className="text-[15px] font-medium text-foreground">Software Engineer · 2027 batch</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {['B.Tech / B.E.', 'CSE · IT · ECE', 'CGPA 7.0+', 'No active backlogs'].map((chip) => (
                    <span
                      key={chip}
                      className="rounded-md border border-border bg-muted/50 px-2 py-1 text-[11px] font-medium text-muted-foreground"
                    >
                      {chip}
                    </span>
                  ))}
                </div>

                <div className="space-y-3 pt-1">
                  {[
                    { label: 'Request sent', done: true },
                    { label: 'Placement cell review', done: true },
                    { label: 'Shortlist dispatched', done: false },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center gap-3">
                      <span
                        className={cn(
                          'flex h-5 w-5 items-center justify-center rounded-full border',
                          row.done
                            ? 'border-success/30 bg-success/10 text-success'
                            : 'border-border bg-muted text-muted-foreground',
                        )}
                      >
                        {row.done ? <Check className="h-3 w-3" strokeWidth={3} /> : <span className="h-1 w-1 rounded-full bg-current" />}
                      </span>
                      <p className={cn('text-[13px]', row.done ? 'text-foreground' : 'text-muted-foreground')}>
                        {row.label}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4 bg-muted/20 p-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Candidates</p>
                {[
                  { initials: 'AV', name: 'Asha Verma', meta: 'CSE · 8.4 CGPA' },
                  { initials: 'RK', name: 'Rahul Kumar', meta: 'IT · 7.9 CGPA' },
                  { initials: 'SN', name: 'Sara Nair', meta: 'ECE · 8.1 CGPA' },
                ].map((person) => (
                  <div key={person.name} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                      {person.initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-foreground">{person.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{person.meta}</p>
                    </div>
                    <Check className="ml-auto h-3.5 w-3.5 text-success" strokeWidth={3} />
                  </div>
                ))}
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Eligible students, ranked by the criteria that were agreed.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Audiences */}
      <section className="border-y border-border/70 bg-muted/30">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <Reveal className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Three sides, one record</p>
            <h2 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.03em] sm:text-[34px]">
              Built for everyone in the room.
            </h2>
          </Reveal>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {audiences.map((audience, index) => (
              <Reveal key={audience.title} delay={index * 0.08}>
                <div className="group flex h-full flex-col rounded-2xl border border-border bg-card p-6 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-muted/60 text-foreground transition-colors group-hover:border-primary/25 group-hover:bg-primary/10 group-hover:text-primary">
                    <audience.icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  </span>
                  <h3 className="mt-5 text-[15px] font-semibold text-foreground">{audience.title}</h3>
                  <p className="mt-1 text-[13px] font-medium text-muted-foreground">{audience.line}</p>
                  <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{audience.body}</p>

                  <ul className="mt-5 space-y-2">
                    {audience.points.map((point) => (
                      <li key={point} className="flex items-center gap-2 text-[12px] text-muted-foreground">
                        <Check className="h-3 w-3 text-primary" strokeWidth={3} />
                        {point}
                      </li>
                    ))}
                  </ul>

                  <Link
                    to={audience.to}
                    className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-medium text-foreground transition-colors hover:text-primary"
                  >
                    {audience.cta}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <Reveal className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">The round, end to end</p>
          <h2 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.03em] sm:text-[34px]">
            Four steps. Nothing lost in between.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            The same rhythm for every institute, so a recruiter always knows where a request stands and a student
            always knows what happens next.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <Reveal key={step.title} delay={index * 0.06} className="bg-card">
              <div className="flex h-full flex-col gap-3 p-6">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                    0{index + 1}
                  </span>
                  {index === 0 ? (
                    <ClipboardCheck className="h-4 w-4 text-muted-foreground/60" strokeWidth={1.8} />
                  ) : null}
                </div>
                <h3 className="text-[15px] font-semibold text-foreground">{step.title}</h3>
                <p className="text-[13px] leading-relaxed text-muted-foreground">{step.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Verification */}
      <section className="border-y border-border/70 bg-muted/30">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <Reveal>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Trust, by design</p>
              <h2 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.03em] sm:text-[34px]">
                Everyone arrives verified.
              </h2>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
                Placement data is personal. Access starts with a real institution, a real company mailbox and a real
                student record — not an open sign-up form.
              </p>
              <Link
                to="/register/institute"
                className={cn(buttonVariants({ variant: 'outline' }), 'mt-7')}
              >
                Register your institute
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Reveal>

            <div className="grid gap-3">
              {verification.map((item, index) => (
                <Reveal key={item.label} delay={index * 0.07}>
                  <div className="flex items-center gap-4 rounded-xl border border-border bg-card px-5 py-4 shadow-xs">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <item.icon className="h-4 w-4" strokeWidth={1.9} />
                    </span>
                    <div>
                      <p className="text-[13px] font-semibold text-foreground">{item.label}</p>
                      <p className="text-[12px] text-muted-foreground">{item.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Closing */}
      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl bg-[#080a0f] px-8 py-14 text-center sm:px-12">
            <div
              className="absolute inset-0 opacity-[0.14]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
                backgroundSize: '56px 56px',
                maskImage: 'radial-gradient(ellipse 60% 70% at 50% 0%, #000 30%, transparent 100%)',
              }}
              aria-hidden
            />
            <div
              className="absolute inset-0"
              style={{ background: 'radial-gradient(ellipse 50% 50% at 50% 0%, rgba(99,102,241,0.28), transparent 70%)' }}
              aria-hidden
            />
            <div className="relative mx-auto max-w-xl">
              <h2 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.035em] text-white sm:text-[40px]">
                Start the next round
                <br />
                <span className="font-display font-normal italic text-white/60">on the right foot.</span>
              </h2>
              <p className="mx-auto mt-4 max-w-md text-[14px] leading-relaxed text-white/50">
                Set up your institute, send your first request, or build a profile that is ready when recruiters arrive.
              </p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link
                  to="/register/institute"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-white px-5 text-[15px] font-medium text-[#0b0d12] transition-transform hover:-translate-y-0.5 sm:w-auto"
                >
                  Register your institute
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex h-11 w-full items-center justify-center rounded-lg border border-white/15 px-5 text-[15px] font-medium text-white/80 transition-colors hover:bg-white/5 sm:w-auto"
                >
                  Sign in
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
};
