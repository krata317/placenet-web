-- Placenet schema.
--
-- One account row per sign-in identity, plus one profile table per role. The
-- profile rows keep their own id so that a deleted account leaves a tombstone
-- behind for history (a shortlist still points at the student who was invited).

CREATE TABLE accounts (
  id                      text PRIMARY KEY,
  role                    text NOT NULL CHECK (role IN ('STUDENT', 'INSTITUTE_ADMIN', 'RECRUITER', 'PLACENET_ADMIN')),
  email                   text NOT NULL,
  username                text,
  password_hash           text NOT NULL,
  email_notifications     boolean NOT NULL DEFAULT true,
  -- Opt-in email second factor. Only recruiters, institute admins and the
  -- platform admin can turn it on.
  two_factor_enabled      boolean NOT NULL DEFAULT false,
  -- Null until the account completes the one-time setup after approval.
  onboarding_completed_at timestamptz,
  -- Set while the account is scheduled for deletion; null otherwise.
  deletion_scheduled_at   timestamptz,
  deletion_source         text CHECK (deletion_source IN ('SELF', 'INSTITUTE', 'INSTITUTE_CLOSED')),
  deletion_requested_at   timestamptz,
  deletion_requested_by   text,
  created_at              timestamptz NOT NULL,
  updated_at              timestamptz NOT NULL
);

CREATE UNIQUE INDEX accounts_email_key_uq ON accounts (lower(email));
CREATE UNIQUE INDEX accounts_username_key_uq ON accounts (lower(username)) WHERE username IS NOT NULL;
CREATE INDEX accounts_role_idx ON accounts (role);
CREATE INDEX accounts_deletion_idx ON accounts (deletion_scheduled_at) WHERE deletion_scheduled_at IS NOT NULL;

CREATE TABLE institutes (
  id                    text PRIMARY KEY,
  aishe_code            text,
  name                  text,
  state                 text,
  district              text,
  website               text,
  contact_email         text,
  contact_phone         text,
  score_type            text NOT NULL DEFAULT 'PERCENTAGE' CHECK (score_type IN ('PERCENTAGE', 'CGPA')),
  score_scale           double precision CHECK (score_scale IS NULL OR (score_scale > 0 AND score_scale <= 100)),
  active                boolean NOT NULL DEFAULT true,
  deletion_scheduled_at timestamptz,
  deletion_source       text CHECK (deletion_source IN ('SELF', 'INSTITUTE', 'INSTITUTE_CLOSED')),
  deletion_requested_at timestamptz,
  deletion_requested_by text,
  deleted_at            timestamptz,
  created_at            timestamptz NOT NULL,
  updated_at            timestamptz NOT NULL
);

CREATE UNIQUE INDEX institutes_aishe_uq ON institutes (aishe_code) WHERE aishe_code IS NOT NULL;
CREATE INDEX institutes_active_idx ON institutes (active) WHERE deleted_at IS NULL;

CREATE TABLE institute_admins (
  account_id   text PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  institute_id text NOT NULL REFERENCES institutes (id) ON DELETE CASCADE,
  full_name    text
);

CREATE INDEX institute_admins_institute_idx ON institute_admins (institute_id);

CREATE TABLE placenet_admins (
  account_id text PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  full_name  text
);

CREATE TABLE recruiters (
  id                  text PRIMARY KEY,
  account_id          text UNIQUE REFERENCES accounts (id) ON DELETE SET NULL,
  company_name        text,
  company_name_key    text,
  website             text,
  contact_person_name text,
  contact_phone       text,
  description         text,
  deleted_at          timestamptz,
  created_at          timestamptz NOT NULL,
  updated_at          timestamptz NOT NULL
);

CREATE UNIQUE INDEX recruiters_company_key_uq ON recruiters (company_name_key) WHERE company_name_key IS NOT NULL;

CREATE TABLE students (
  id             text PRIMARY KEY,
  account_id     text UNIQUE REFERENCES accounts (id) ON DELETE SET NULL,
  institute_id   text NOT NULL REFERENCES institutes (id) ON DELETE CASCADE,
  full_name      text,
  roll_number    text,
  roll_number_key text,
  date_of_birth  text,
  gender         text CHECK (gender IS NULL OR gender IN ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY')),
  phone          text,
  city           text,
  state          text,
  linkedin       text,
  github         text,
  portfolio      text,
  resume_url     text,
  deleted_at     timestamptz,
  created_at     timestamptz NOT NULL,
  updated_at     timestamptz NOT NULL
);

CREATE UNIQUE INDEX students_roll_uq ON students (institute_id, roll_number_key) WHERE roll_number_key IS NOT NULL;
CREATE INDEX students_institute_idx ON students (institute_id) WHERE deleted_at IS NULL;

-- One row per student while the placement cell has them barred from shortlists.
-- A row whose until_date has passed is ignored by every query, so an expired
-- blacklist needs no cleanup. Lifting one deletes the row.
CREATE TABLE student_blacklists (
  id           text PRIMARY KEY,
  student_id   text NOT NULL UNIQUE REFERENCES students (id) ON DELETE CASCADE,
  institute_id text NOT NULL REFERENCES institutes (id) ON DELETE CASCADE,
  until_date   date NOT NULL,
  reason       text,
  created_by   text,
  created_at   timestamptz NOT NULL,
  updated_at   timestamptz NOT NULL
);

CREATE INDEX student_blacklists_until_idx ON student_blacklists (until_date);
CREATE INDEX student_blacklists_institute_idx ON student_blacklists (institute_id);

CREATE TABLE courses (
  id           text PRIMARY KEY,
  institute_id text NOT NULL REFERENCES institutes (id) ON DELETE CASCADE,
  name         text NOT NULL,
  name_key     text NOT NULL,
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL,
  updated_at   timestamptz NOT NULL,
  UNIQUE (institute_id, name_key)
);

-- One catalogue for the whole platform, defined in code: packages/shared/src/skills.ts.
-- Skills are product vocabulary rather than customer data, so there is no
-- `skills` table to seed. These two join tables store the catalogue id as plain
-- text; readers resolve the display name from the code list and silently drop
-- ids the list no longer knows.

CREATE TABLE educations (
  id              text PRIMARY KEY,
  student_id      text NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  level           text NOT NULL CHECK (level IN ('CLASS_10', 'CLASS_12', 'ONGOING', 'MINOR')),
  board           text,
  stream          text,
  course_id       text REFERENCES courses (id) ON DELETE SET NULL,
  course_name     text,
  passing_year    integer,
  score_type      text CHECK (score_type IS NULL OR score_type IN ('PERCENTAGE', 'CGPA')),
  score_value     double precision,
  score_scale     double precision,
  active_backlogs integer,
  created_at      timestamptz NOT NULL,
  updated_at      timestamptz NOT NULL,
  UNIQUE (student_id, level)
);

CREATE INDEX educations_course_idx ON educations (course_id);

CREATE TABLE student_skills (
  student_id text NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  -- A catalogue id from packages/shared/src/skills.ts.
  skill_id   text NOT NULL,
  PRIMARY KEY (student_id, skill_id)
);

CREATE INDEX student_skills_skill_idx ON student_skills (skill_id);

CREATE TABLE hiring_requests (
  id                      text PRIMARY KEY,
  recruiter_id            text NOT NULL REFERENCES recruiters (id) ON DELETE CASCADE,
  institute_id            text NOT NULL REFERENCES institutes (id) ON DELETE CASCADE,
  title                   text NOT NULL,
  description             text NOT NULL,
  location                text,
  employment_type         text,
  registration_url        text NOT NULL,
  assessment_instructions text,
  criteria                jsonb NOT NULL,
  status                  text NOT NULL CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'CLOSED')),
  submitted_at            timestamptz,
  reviewed_at             timestamptz,
  review_note             text,
  reviewed_by_admin_id    text,
  closed_at               timestamptz,
  -- Set while one side has asked to close and the other has not answered.
  closure_requested_by    text CHECK (closure_requested_by IN ('RECRUITER', 'INSTITUTE')),
  closure_requested_at    timestamptz,
  shortlist_dispatched_at timestamptz,
  created_at              timestamptz NOT NULL,
  updated_at              timestamptz NOT NULL
);

CREATE INDEX requests_institute_idx ON hiring_requests (institute_id, status);
CREATE INDEX requests_recruiter_idx ON hiring_requests (recruiter_id, status);
CREATE INDEX requests_criteria_idx ON hiring_requests USING gin (criteria jsonb_path_ops);

-- The skills a request asks for. They never filter the shortlist; they are the
-- yardstick for the student's own "compare skills" view.
CREATE TABLE request_skills (
  request_id text NOT NULL REFERENCES hiring_requests (id) ON DELETE CASCADE,
  -- A catalogue id from packages/shared/src/skills.ts.
  skill_id   text NOT NULL,
  PRIMARY KEY (request_id, skill_id)
);

CREATE INDEX request_skills_skill_idx ON request_skills (skill_id);

-- One row per (request, student). A student is either shortlisted (DRAFT) or
-- has been sent the announcement (DISPATCHED).
CREATE TABLE shortlists (
  id             text PRIMARY KEY,
  request_id     text NOT NULL REFERENCES hiring_requests (id) ON DELETE CASCADE,
  student_id     text NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  institute_id   text NOT NULL REFERENCES institutes (id) ON DELETE CASCADE,
  status         text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'DISPATCHED')),
  shortlisted_at timestamptz NOT NULL,
  dispatched_at  timestamptz,
  admin_id       text,
  UNIQUE (request_id, student_id)
);

CREATE INDEX shortlists_request_idx ON shortlists (request_id);
CREATE INDEX shortlists_student_idx ON shortlists (student_id, dispatched_at DESC);

-- Two conversations per request: recruiter <-> institute (two-way) and
-- institute -> shortlisted students (one-way). Messages are plain text.
CREATE TABLE announcement_channels (
  id         text PRIMARY KEY,
  request_id text NOT NULL REFERENCES hiring_requests (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('RECRUITER_INSTITUTE', 'INSTITUTE_STUDENTS')),
  created_at timestamptz NOT NULL,
  -- Set when the request closes; the channel is purged 90 days later.
  closed_at  timestamptz,
  UNIQUE (request_id, kind)
);

CREATE INDEX announcement_channels_closed_idx ON announcement_channels (closed_at) WHERE closed_at IS NOT NULL;

CREATE TABLE channel_members (
  channel_id   text NOT NULL REFERENCES announcement_channels (id) ON DELETE CASCADE,
  account_id   text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  last_read_at timestamptz,
  PRIMARY KEY (channel_id, account_id)
);

CREATE INDEX channel_members_account_idx ON channel_members (account_id);

CREATE TABLE announcements (
  id                text PRIMARY KEY,
  channel_id        text NOT NULL REFERENCES announcement_channels (id) ON DELETE CASCADE,
  -- Null for messages the platform wrote itself.
  sender_account_id text REFERENCES accounts (id) ON DELETE SET NULL,
  kind              text NOT NULL CHECK (kind IN ('MANUAL', 'SYSTEM', 'CLOSURE_REQUEST', 'CLOSURE_APPROVED', 'CLOSURE_DECLINED')),
  body              text NOT NULL,
  created_at        timestamptz NOT NULL
);

CREATE INDEX announcements_channel_idx ON announcements (channel_id, created_at DESC, id DESC);

CREATE TABLE sessions (
  sid        text PRIMARY KEY,
  data       jsonb NOT NULL,
  user_id    text,
  expires_at timestamptz NOT NULL
);

CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE onboarding_requests (
  id              text PRIMARY KEY,
  institute_id    text NOT NULL REFERENCES institutes (id) ON DELETE CASCADE,
  full_name       text NOT NULL,
  email           text NOT NULL,
  email_key       text NOT NULL,
  roll_number     text NOT NULL,
  roll_number_key text NOT NULL,
  password_hash   text,
  status          text NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')),
  decision_note   text,
  decided_by      text,
  decided_at      timestamptz,
  -- One open request per address per institute. Released on every decision.
  pending_key     text,
  created_at      timestamptz NOT NULL,
  updated_at      timestamptz NOT NULL,
  expires_at      timestamptz NOT NULL
);

CREATE UNIQUE INDEX onboarding_pending_uq ON onboarding_requests (pending_key) WHERE pending_key IS NOT NULL;
CREATE INDEX onboarding_institute_idx ON onboarding_requests (institute_id, status);
CREATE INDEX onboarding_roll_idx ON onboarding_requests (institute_id, roll_number_key);
CREATE INDEX onboarding_email_idx ON onboarding_requests (institute_id, email_key);

CREATE TABLE email_bans (
  id           text PRIMARY KEY,
  institute_id text NOT NULL REFERENCES institutes (id) ON DELETE CASCADE,
  email        text NOT NULL,
  email_key    text NOT NULL,
  reason       text,
  created_at   timestamptz NOT NULL,
  updated_at   timestamptz NOT NULL,
  UNIQUE (institute_id, email_key)
);

CREATE TABLE pending_registrations (
  id               text PRIMARY KEY,
  pending_key      text NOT NULL UNIQUE,
  type             text NOT NULL CHECK (type IN ('INSTITUTE', 'RECRUITER')),
  email            text NOT NULL,
  status           text NOT NULL CHECK (status IN ('AWAITING_OTP', 'VERIFIED', 'SUBMITTED')),
  aishe_code       text,
  institute_name   text,
  state            text,
  district         text,
  company_name     text,
  company_name_key text,
  website          text,
  password_hash    text,
  otp_hash         text,
  otp_expires_at   timestamptz,
  otp_attempts     integer NOT NULL DEFAULT 0,
  otp_resends      integer NOT NULL DEFAULT 0,
  otp_last_sent_at timestamptz,
  token_hash       text,
  token_expires_at timestamptz,
  token_used_at    timestamptz,
  created_at       timestamptz NOT NULL,
  updated_at       timestamptz NOT NULL
);

CREATE INDEX pending_registrations_token_idx ON pending_registrations (token_hash);
CREATE INDEX pending_registrations_updated_idx ON pending_registrations (updated_at);

CREATE TABLE registration_requests (
  id               text PRIMARY KEY,
  kind             text NOT NULL CHECK (kind IN ('INSTITUTE', 'RECRUITER')),
  email            text NOT NULL,
  email_key        text NOT NULL,
  password_hash    text NOT NULL,
  description      text,
  institute_name   text,
  aishe_code       text,
  state            text,
  district         text,
  company_name     text,
  company_name_key text,
  website          text,
  status           text NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  remarks          text,
  decided_by       text,
  decided_at       timestamptz,
  -- One open request per institute or company. Released on every decision.
  pending_key      text,
  created_at       timestamptz NOT NULL,
  updated_at       timestamptz NOT NULL
);

CREATE UNIQUE INDEX registration_requests_pending_uq ON registration_requests (pending_key) WHERE pending_key IS NOT NULL;
CREATE INDEX registration_requests_status_idx ON registration_requests (status, created_at DESC);
CREATE INDEX registration_requests_pending_age_idx ON registration_requests (created_at) WHERE status = 'PENDING';
CREATE INDEX registration_requests_email_idx ON registration_requests (email_key, kind);

CREATE TABLE password_resets (
  id           text PRIMARY KEY,
  token_hash   text NOT NULL UNIQUE,
  account_kind text NOT NULL,
  account_id   text NOT NULL,
  email        text NOT NULL,
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz,
  created_at   timestamptz NOT NULL
);

CREATE INDEX password_resets_account_idx ON password_resets (account_id) WHERE used_at IS NULL;

-- The second step of a two-factor sign-in. Created only after the password has
-- been checked; the session is not established until the code is entered.
CREATE TABLE login_challenges (
  id           text PRIMARY KEY,
  account_id   text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  otp_hash     text NOT NULL,
  attempts     integer NOT NULL DEFAULT 0,
  resends      integer NOT NULL DEFAULT 0,
  last_sent_at timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz,
  created_at   timestamptz NOT NULL
);

CREATE INDEX login_challenges_account_idx ON login_challenges (account_id);
CREATE INDEX login_challenges_expiry_idx ON login_challenges (expires_at);

CREATE TABLE rate_limits (
  key      text PRIMARY KEY,
  count    integer NOT NULL,
  reset_at timestamptz NOT NULL
);

CREATE INDEX rate_limits_reset_idx ON rate_limits (reset_at);
