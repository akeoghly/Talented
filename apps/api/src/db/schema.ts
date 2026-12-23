import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { ApplicationEvent, CallbackInvite, Category, PackageVisibility, Role, UsageTerms, WorkType } from '@talented/core';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' });

export const orgs = pgTable('orgs', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['agency', 'company'] }).notNull(),
  name: text('name').notNull(),
  uen: text('uen').notNull(),
  verification: text('verification', { enum: ['unverified', 'pending', 'verified', 'rejected'] }).notNull().default('pending'),
  divisions: jsonb('divisions').$type<Category[]>(),
  /** Kill switch: a suspended organisation can't act, and its members' sessions end. */
  suspendedAt: ts('suspended_at'),
  /** When an admin verified it. New organisations have lower posting limits for 30 days (SECURITY.md §4.3). */
  verifiedAt: ts('verified_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [
  // Only a verified organisation holds its UEN, so signing up first can't squat a
  // real company's UEN (F11). Competing sign-ups wait side by side for review.
  uniqueIndex('orgs_uen_verified_idx').on(t.uen).where(sql`verification = 'verified'`),
  index('orgs_uen_idx').on(t.uen),
]);

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  roles: jsonb('roles').$type<Role[]>().notNull().default([]),
  /** Only the birth year is kept, plus when 18+ was confirmed (F16). */
  birthYear: integer('birth_year'),
  adultConfirmedAt: ts('adult_confirmed_at'),
  /** Which terms and privacy notice version the person agreed to at sign-up, and when (SECURITY.md §4.4). */
  termsVersion: text('terms_version'),
  termsAcceptedAt: ts('terms_accepted_at'),
  /** Set when the person asks to delete their account; purged 14 days later (F14). */
  deletionRequestedAt: ts('deletion_requested_at'),
  deletedAt: ts('deleted_at'),
  orgId: text('org_id').references(() => orgs.id),
  /** Checked on every request: suspended and deleted users are refused straight away. */
  status: text('status', { enum: ['active', 'suspended', 'deleted'] }).notNull().default('active'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('users_email_idx').on(t.email), index('users_org_idx').on(t.orgId)]);

export const signInCodes = pgTable('sign_in_codes', {
  email: text('email').primaryKey(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: ts('expires_at').notNull(),
});

export const talentProfiles = pgTable('talent_profiles', {
  userId: text('user_id').primaryKey().references(() => users.id),
  displayName: text('display_name').notNull(),
  playingAgeMin: integer('playing_age_min').notNull(),
  playingAgeMax: integer('playing_age_max').notNull(),
  heightCm: integer('height_cm'),
  languages: jsonb('languages').$type<string[]>().notNull(),
  workTypes: jsonb('work_types').$type<WorkType[]>().notNull(),
  region: text('region').notNull(),
  bio: text('bio'),
  photoCount: integer('photo_count').notNull().default(0),
  hasReel: boolean('has_reel').notNull().default(false),
  tone: integer('tone').notNull().default(0),
  /** Scout only lists talent who opted in (SECURITY.md F4). */
  openToRepresentation: boolean('open_to_representation').notNull().default(false),
});

export const representations = pgTable('representations', {
  talentId: text('talent_id').notNull().references(() => users.id),
  agencyId: text('agency_id').notNull().references(() => orgs.id),
  divisions: jsonb('divisions').$type<Category[]>().notNull().default([]),
  directRule: text('direct_rule', { enum: ['cc_me', 'through_me', 'freelance_outside_divisions'] }).notNull().default('cc_me'),
  status: text('status', { enum: ['active', 'ended'] }).notNull().default('active'),
  notes: text('notes'),
}, (t) => [primaryKey({ columns: [t.talentId, t.agencyId] }), index('representations_agency_idx').on(t.agencyId)]);

export const castings = pgTable('castings', {
  id: text('id').primaryKey(),
  postedByOrgId: text('posted_by_org_id').notNull().references(() => orgs.id),
  posterType: text('poster_type', { enum: ['agency', 'company'] }).notNull(),
  clientName: text('client_name'),
  clientHidden: boolean('client_hidden').notNull().default(false),
  clientDescriptor: text('client_descriptor'),
  title: text('title').notNull(),
  category: text('category').$type<Category>().notNull(),
  status: text('status', { enum: ['draft', 'open', 'closed'] }).notNull().default('open'),
  closesAt: ts('closes_at').notNull(),
  usage: jsonb('usage').$type<UsageTerms>().notNull(),
  location: text('location').notNull(),
  agencyCommissionPct: integer('agency_commission_pct'),
  featured: boolean('featured').notNull().default(false),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('castings_status_idx').on(t.status, t.closesAt), index('castings_org_idx').on(t.postedByOrgId)]);

export const castingRoles = pgTable('casting_roles', {
  id: text('id').primaryKey(),
  castingId: text('casting_id').notNull().references(() => castings.id),
  name: text('name').notNull(),
  description: text('description'),
  ageMin: integer('age_min').notNull(),
  ageMax: integer('age_max').notNull(),
  feeCents: integer('fee_cents').notNull(),
  feeUnit: text('fee_unit', { enum: ['day', 'half_day', 'project', 'hour'] }).notNull(),
  feeNote: text('fee_note'),
  shootDates: jsonb('shoot_dates').$type<string[]>().notNull(),
  fittingDate: date('fitting_date', { mode: 'string' }),
  applicationMode: text('application_mode', { enum: ['open', 'agency_only', 'direct_only', 'roster_only', 'roster_and_freelancers'] }).notNull(),
  languages: jsonb('languages').$type<string[]>(),
  screeningQuestion: text('screening_question'),
  selfTape: text('self_tape', { enum: ['none', 'optional', 'required'] }).notNull().default('none'),
}, (t) => [index('roles_casting_idx').on(t.castingId)]);

export const applications = pgTable('applications', {
  id: text('id').primaryKey(),
  roleId: text('role_id').notNull().references(() => castingRoles.id),
  castingId: text('casting_id').notNull().references(() => castings.id),
  talentId: text('talent_id').notNull().references(() => users.id),
  source: text('source', { enum: ['direct', 'agency_submission'] }).notNull(),
  agencyId: text('agency_id').references(() => orgs.id),
  status: text('status', { enum: ['sent', 'viewed', 'shortlisted', 'callback', 'booked', 'not_selected', 'withdrawn'] }).notNull(),
  answer: text('answer'),
  confirmedDates: jsonb('confirmed_dates').$type<string[]>().notNull().default([]),
  selfTapeUrl: text('self_tape_url'),
  history: jsonb('history').$type<ApplicationEvent[]>().notNull().default([]),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('applications_role_talent_idx').on(t.roleId, t.talentId),
  index('applications_agency_idx').on(t.agencyId),
  index('applications_talent_idx').on(t.talentId),
  index('applications_casting_idx').on(t.castingId),
]);

export const availability = pgTable('availability', {
  talentId: text('talent_id').notNull().references(() => users.id),
  date: date('date', { mode: 'string' }).notNull(),
  state: text('state', { enum: ['booked', 'hold', 'free'] }).notNull(),
  note: text('note'),
}, (t) => [primaryKey({ columns: [t.talentId, t.date] })]);

export const packages = pgTable('packages', {
  id: text('id').primaryKey(),
  agencyId: text('agency_id').notNull().references(() => orgs.id),
  title: text('title').notNull(),
  clientName: text('client_name').notNull(),
  talentIds: jsonb('talent_ids').$type<string[]>().notNull(),
  show: jsonb('show').$type<PackageVisibility>().notNull(),
  token: text('token').notNull(),
  expiresAt: ts('expires_at').notNull(),
  /** Set when the agency turns the link off (F9). */
  revokedAt: ts('revoked_at'),
  viewCount: integer('view_count').notNull().default(0),
  lastViewedAt: ts('last_viewed_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('packages_token_idx').on(t.token), index('packages_agency_idx').on(t.agencyId)]);

export const threads = pgTable('threads', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['casting', 'representation'] }).notNull(),
  castingId: text('casting_id').references(() => castings.id),
  subject: text('subject').notNull(),
  participantIds: jsonb('participant_ids').$type<string[]>().notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('threads_participants_idx').using('gin', t.participantIds.op('jsonb_path_ops')), index('threads_casting_idx').on(t.castingId)]);

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull().references(() => threads.id),
  senderId: text('sender_id').notNull().references(() => users.id),
  kind: text('kind', { enum: ['text', 'status', 'callback_invite'] }).notNull(),
  body: text('body').notNull(),
  invite: jsonb('invite').$type<CallbackInvite>(),
  held: boolean('held').notNull().default(false),
  heldReasons: jsonb('held_reasons').$type<string[]>(),
  /** Held messages stay hidden from the other side until an admin releases them. */
  review: text('review', { enum: ['released', 'denied'] }),
  reviewedAt: ts('reviewed_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('messages_thread_idx').on(t.threadId, t.createdAt), index('messages_sender_idx').on(t.senderId)]);

export const threadReads = pgTable('thread_reads', {
  threadId: text('thread_id').notNull().references(() => threads.id),
  userId: text('user_id').notNull().references(() => users.id),
  readAt: ts('read_at').notNull(),
}, (t) => [primaryKey({ columns: [t.threadId, t.userId] })]);

export const pushTokens = pgTable('push_tokens', {
  token: text('token').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  platform: text('platform', { enum: ['ios', 'android'] }).notNull(),
  /** The device's session: signing out of it stops its notifications. */
  sessionId: text('session_id'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('push_tokens_user_idx').on(t.userId)]);

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  title: text('title').notNull(),
  body: text('body').notNull(),
  link: text('link'),
  readAt: ts('read_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)]);

/** One row per signed-in device. Refresh tokens rotate; reusing an old one revokes the session. */
export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  deviceLabel: text('device_label'),
  createdAt: ts('created_at').notNull().defaultNow(),
  lastUsedAt: ts('last_used_at').notNull().defaultNow(),
  /** Absolute limit, however active the session is. */
  expiresAt: ts('expires_at').notNull(),
  revokedAt: ts('revoked_at'),
  revokedReason: text('revoked_reason'),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

/** Only SHA-256 hashes of refresh tokens are stored. */
export const refreshTokens = pgTable('refresh_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  sessionId: text('session_id').notNull().references(() => sessions.id),
  createdAt: ts('created_at').notNull().defaultNow(),
  usedAt: ts('used_at'),
}, (t) => [index('refresh_tokens_session_idx').on(t.sessionId)]);

/** Fixed-window counters for rate limits that must hold across API instances. */
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  resetAt: ts('reset_at').notNull(),
});

/**
 * Talent photos (B6). The files live in private storage under
 * photos/<userId>/<id>/{full,thumb}.jpg, re-encoded with no metadata.
 * Position 0 is the headshot shown first.
 */
export const photos = pgTable('photos', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  position: integer('position').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  bytes: integer('bytes').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('photos_user_idx').on(t.userId, t.position)]);

/** A person who blocked another: neither can message the other (F12). */
export const blocks = pgTable('blocks', {
  blockerId: text('blocker_id').notNull().references(() => users.id),
  blockedId: text('blocked_id').notNull().references(() => users.id),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index('blocks_blocked_idx').on(t.blockedId)]);

export const reports = pgTable('reports', {
  id: text('id').primaryKey(),
  reporterId: text('reporter_id').notNull().references(() => users.id),
  subjectType: text('subject_type', { enum: ['user', 'message', 'casting'] }).notNull(),
  subjectId: text('subject_id').notNull(),
  reason: text('reason', { enum: ['scam', 'asks_for_money', 'harassment', 'inappropriate', 'fake', 'other'] }).notNull(),
  note: text('note'),
  status: text('status', { enum: ['open', 'actioned', 'dismissed'] }).notNull().default('open'),
  resolution: text('resolution'),
  resolvedAt: ts('resolved_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('reports_status_idx').on(t.status, t.createdAt)]);

/** Append-only record of sensitive actions (F13). Nothing updates or deletes rows here. */
export const auditLog = pgTable('audit_log', {
  id: text('id').primaryKey(),
  actorType: text('actor_type', { enum: ['user', 'admin', 'system'] }).notNull(),
  actorId: text('actor_id'),
  action: text('action').notNull(),
  subjectType: text('subject_type').notNull(),
  subjectId: text('subject_id').notNull(),
  detail: jsonb('detail').$type<Record<string, unknown>>(),
  createdAt: ts('created_at').notNull().defaultNow(),
}, (t) => [index('audit_subject_idx').on(t.subjectType, t.subjectId), index('audit_created_idx').on(t.createdAt)]);

/** People who can use the admin page. Only emails listed in ADMIN_EMAILS can sign in. */
export const admins = pgTable('admins', {
  email: text('email').primaryKey(),
  /** Authenticator secret, encrypted (totp.ts). Null until enrolled. */
  totpSecret: text('totp_secret'),
  /** Last accepted 30-second step, so a code can't be used twice. */
  lastTotpStep: integer('last_totp_step'),
  /** Enrolment in progress: the proposed secret and a hash of the one-time enrolment token. */
  pendingTotpSecret: text('pending_totp_secret'),
  enrolTokenHash: text('enrol_token_hash'),
  enrolExpiresAt: ts('enrol_expires_at'),
  enrolledAt: ts('enrolled_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

/** Admin sessions: 8 hours at most, 30 minutes idle. Only SHA-256 hashes of tokens are stored. */
export const adminSessions = pgTable('admin_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  email: text('email').notNull().references(() => admins.email),
  createdAt: ts('created_at').notNull().defaultNow(),
  lastUsedAt: ts('last_used_at').notNull().defaultNow(),
  expiresAt: ts('expires_at').notNull(),
  revokedAt: ts('revoked_at'),
});

/** Result of the automatic ACRA lookup for an organisation's UEN. */
export const acraChecks = pgTable('acra_checks', {
  orgId: text('org_id').primaryKey().references(() => orgs.id),
  checkedAt: ts('checked_at').notNull().defaultNow(),
  found: boolean('found'),
  entityName: text('entity_name'),
  entityStatus: text('entity_status'),
  nameMatches: boolean('name_matches'),
  error: text('error'),
});
