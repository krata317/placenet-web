# Placenet

**Placement season, run with clarity.**

Placenet is the shared workspace where students, recruiters and institute
placement teams run campus hiring together — from the first request to the final
shortlist.

---

## Why Placenet

Campus hiring usually lives in spreadsheets, forwarded emails and group chats.
Placenet replaces that with one record everyone can see:

- **Recruiters** know exactly where each request stands.
- **Placement teams** review, approve and shortlist without chasing anyone.
- **Students** hear about the roles they are actually being put forward for.

Nothing reaches a student until the placement team confirms it.

## Built for three sides of the table

### Students
One profile for academics, skills and experience. Students join with their
institute code and a registration number; the placement team approves the
request before the account opens. They see live feedback on what is missing, and
a notification whenever they are shortlisted for a role.

### Recruiters
One account for every campus. Send a structured request to as many institutes as
you like, with clear criteria per role, and follow each one from review to
shortlist.

### Institutes
A placement workspace with a verified institute profile, a join-request queue, a
shared student directory ordered by registration number, a skill catalogue and a
complete record of every decision.

## How a round works

1. **Verified** — institutes are matched to the official AISHE directory,
   recruiters confirm a company mailbox, and students request to join with their
   institute code. The placement team approves each request.
2. **Requested** — a recruiter picks the institutes and roles, with the criteria
   that actually matter: degree, branch, scores, backlogs, skills.
3. **Reviewed** — the placement team approves the request, asks for changes, or
   declines. Every decision is dated and attributed.
4. **Shortlisted** — eligible students are compared side by side. The final list
   is sent once, and every selected student is notified.

## Getting started

| You are | Start here |
| --- | --- |
| A student | Create a student account — you will need the code from your placement team. |
| A recruiter | Create a recruiter account — all you need is a company name and work email. |
| An institute | Register your institute — have your AISHE code to hand. |

Already have an account? Sign in.

## Running locally

```bash
cp .env.example .env   # then set NEO4J_* and a long SESSION_SECRET
npm install            # install dependencies
npm run db:init        # create constraints and indexes
npm run dev            # API on :4000, web on :5173
```

Other commands:

```bash
npm run typecheck      # type-check every workspace
npm test               # API and web test suites
npm run build          # production build of both apps
npm run db:check       # what the database currently holds
```

The browser suite needs a running stack and a seeded institute:

```bash
npm run db:seed                                   # prints an institute code
E2E_STUDENT_CODE=<that code> npm run test:e2e     # API on :4000, web on :5173
```

It uses the locally installed Chrome, creates its own student each run, and
covers onboarding, scheduled removal and the shell layout.

Configuration lives in `.env` at the repository root; `.env.example` documents
every value. Neo4j is the only datastore — point `NEO4J_URI`, `NEO4J_USERNAME`,
`NEO4J_PASSWORD` and `NEO4J_DATABASE` at any instance, then run `npm run db:init`
once.

Email uses a safe local mode by default: messages are written to the API log
instead of being sent, which is enough to complete registration and password
flows while developing. Set `EMAIL_TRANSPORT=smtp` and the `SMTP_*` values to
deliver real mail.

The integration tests wipe the database they target, so they only run when
`TEST_NEO4J_*` is set. Point them at a dedicated database name; if you must use
the application database, also set `TEST_NEO4J_ALLOW_SHARED_DB=true`. Without
those values the integration suites skip and the unit suites still run.

## Stack

React 18, Vite, TypeScript and Tailwind CSS on the front end. Node.js, Express,
TypeScript and Neo4j on the back end. Vitest, React Testing Library and Supertest
for tests.

## License

MIT — see [LICENSE.txt](LICENSE.txt).
