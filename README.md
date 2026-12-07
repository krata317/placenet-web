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
- **Students** hear about the jobs they are actually being put forward for.

Nothing reaches a student until the placement team confirms it.

## Built for three sides of the table

### Students
One profile for academics and skills. Students pick their institute and send a
join request; the placement team approves it before the account opens. They see
live feedback on what is missing, and every request they are shortlisted for
appears in their Requests tab with the job details and the placement cell's
announcements.

### Recruiters
One account for every campus. Send a structured request to as many institutes as
you like, with clear academic criteria, and follow each one from review to
shortlist in a conversation with the placement cell.

### Institutes
A placement workspace with a verified institute profile, a join-request queue, a
shared student directory ordered by registration number, a course catalogue,
blacklisting for students who should sit a season out, and a complete record of
every decision.

## How a round works

1. **Verified** — institutes pick themselves from the official AISHE directory
   and recruiters confirm a company mailbox. Both requests go to the Placenet
   administrator, who approves or declines them. Students pick a registered
   institute and ask its placement team to let them in.
2. **Requested** — a recruiter picks an institute and a job, with the criteria
   that actually matter: course, scores, backlogs, and the skills they hope to
   find.
3. **Reviewed** — the placement team approves the request, asks for changes, or
   declines. Every decision is dated and attributed.
4. **Shortlisted** — eligible students are compared side by side. The final list
   is sent once, and every selected student is notified.

## Getting started

| You are | Start here |
| --- | --- |
| A student | Create a student account — pick your institute from the list and send a join request. |
| A recruiter | Create a recruiter account — all you need is a company name and work email. |
| An institute | Register your institute — find it in the AISHE directory, then send the request. |

Already have an account? Sign in.

## Running locally

```bash
# one-time: create the role and the two databases (psql as the postgres user)
#   CREATE ROLE placenet LOGIN PASSWORD 'placenet';
#   CREATE DATABASE placenet OWNER placenet;
#   CREATE DATABASE placenet_test OWNER placenet;

cp .env.example .env   # then set DATABASE_URL and a long SESSION_SECRET
npm install            # install dependencies
npm run db:init        # apply the SQL migrations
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
npm run db:seed -- --confirm=placenet   # a ready-to-use institute
npm run test:e2e                        # API on :4000, web on :5173
```

It uses the locally installed Chrome, creates its own student each run, and
covers onboarding, scheduled removal and the shell layout.

Configuration lives in `.env` at the repository root; `.env.example` documents
every value. PostgreSQL is the only datastore — point `DATABASE_URL` at any
instance, then run `npm run db:init` once. Migrations live in
`apps/api/migrations/` and are applied in filename order, each in its own
transaction, recorded in `schema_migrations`.

Email uses a safe local mode by default: messages are written to the API log
instead of being sent, which is enough to complete registration and password
flows while developing. Set `EMAIL_TRANSPORT=smtp` and the `SMTP_*` values to
deliver real mail.

The integration tests empty every table in the database they target, so they
only run when `TEST_DATABASE_URL` is set and it names a different database from
`DATABASE_URL`. Without it the integration suites skip and the unit suites
still run.

## Stack

React 18, Vite, TypeScript and Tailwind CSS on the front end. Node.js, Express,
TypeScript and PostgreSQL on the back end. Vitest, React Testing Library and
Supertest for tests.

## License

MIT — see [LICENSE.txt](LICENSE.txt).
