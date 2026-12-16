import type {
  ApplicationMode,
  ApplicationStatus,
  AvailabilityDay,
  Casting,
  CastingRole,
  Category,
  Representation,
  Role,
  TalentProfile,
  UsageTerms,
} from './types';

/* ---------- Age ---------- */

export const MIN_AGE = 18;

/** Whole years between a YYYY-MM-DD birth date and `today` (YYYY-MM-DD). */
export function ageOn(dateOfBirth: string, today: string): number {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

export function isAdult(dateOfBirth: string, today: string): boolean {
  return ageOn(dateOfBirth, today) >= MIN_AGE;
}

/* ---------- Organisations ---------- */

/**
 * Format check for a Singapore UEN. This only rejects obvious typos;
 * verification against ACRA records happens before an org gets its badge.
 * - Businesses: 8 digits + check letter (53012345D)
 * - Local companies: 9 digits (year + number) + check letter (201912345K)
 * - Other entities: T/S/R + 2-digit year + 2-letter type + 4 digits + check letter (T09LL0001B)
 */
export function isPlausibleUen(raw: string): boolean {
  const uen = raw.trim().toUpperCase();
  return /^\d{8}[A-Z]$/.test(uen) || /^(19|20)\d{7}[A-Z]$/.test(uen) || /^[TSR]\d{2}[A-Z]{2}\d{4}[A-Z]$/.test(uen);
}

/* ---------- Who can apply (agency protection) ---------- */

export interface ApplyContext {
  role: Pick<CastingRole, 'applicationMode'>;
  casting: Pick<Casting, 'postedByOrgId' | 'posterType' | 'category'>;
  /** The talent's active representation, if any. */
  representation?: Pick<Representation, 'agencyId' | 'divisions' | 'directRule' | 'status'>;
}

export type ApplyDecision =
  | { allowed: true; source: 'direct'; linkedAgencyId?: string }
  | { allowed: false; reason: 'agency_only' | 'through_agent' | 'roster_only' | 'other_agency' };

function activeRep(rep: ApplyContext['representation']) {
  return rep && rep.status === 'active' ? rep : undefined;
}

function coversCategory(divisions: Category[], category: Category): boolean {
  return divisions.length === 0 || divisions.includes(category);
}

/**
 * Decides whether a talent may apply to a role themselves, and which agency the
 * application is linked to. Represented talent are never cut out of their agency:
 * a direct application is linked to the agency unless the casting is outside the
 * agency's divisions and the agency lets them freelance there.
 */
export function decideDirectApplication(ctx: ApplyContext): ApplyDecision {
  const mode: ApplicationMode = ctx.role.applicationMode;
  const rep = activeRep(ctx.representation);
  const covered = rep ? coversCategory(rep.divisions, ctx.casting.category) : false;
  const actsAsFreelancer = !rep || (!covered && rep.directRule === 'freelance_outside_divisions');

  if (mode === 'agency_only') return { allowed: false, reason: 'agency_only' };

  if (mode === 'roster_only' || mode === 'roster_and_freelancers') {
    const onPosterRoster = rep?.agencyId === ctx.casting.postedByOrgId;
    if (onPosterRoster) return { allowed: true, source: 'direct', linkedAgencyId: rep!.agencyId };
    if (mode === 'roster_only') return { allowed: false, reason: 'roster_only' };
    // roster_and_freelancers: unrepresented talent may apply; the posting agency
    // manages them for this job only. Other agencies' talent may not.
    if (actsAsFreelancer) return { allowed: true, source: 'direct', linkedAgencyId: ctx.casting.postedByOrgId };
    return { allowed: false, reason: 'other_agency' };
  }

  // open or direct_only
  if (!rep || actsAsFreelancer) return { allowed: true, source: 'direct' };
  if (rep.directRule === 'through_me') return { allowed: false, reason: 'through_agent' };
  return { allowed: true, source: 'direct', linkedAgencyId: rep.agencyId };
}

/** Whether an agency may submit one of its roster to a role. */
export function canAgencySubmit(mode: ApplicationMode, agencyId: string, casting: Pick<Casting, 'postedByOrgId'>): boolean {
  if (mode === 'direct_only') return false;
  if (mode === 'roster_only' || mode === 'roster_and_freelancers') return casting.postedByOrgId === agencyId;
  return true;
}

export const APPLY_BLOCK_MESSAGES: Record<Extract<ApplyDecision, { allowed: false }>['reason'], string> = {
  agency_only: 'This role takes agency submissions only. Ask your agent to submit you.',
  through_agent: 'Your agency handles applications for you. Ask your agent to submit you.',
  roster_only: 'This casting is open to the posting agency’s own talent only.',
  other_agency: 'This casting is open to the agency’s talent and freelancers. Ask your agent about it.',
};

/* ---------- Application stages ---------- */

const NEXT: Record<ApplicationStatus, ApplicationStatus[]> = {
  sent: ['viewed', 'shortlisted', 'not_selected', 'withdrawn'],
  viewed: ['shortlisted', 'not_selected', 'withdrawn'],
  shortlisted: ['callback', 'booked', 'not_selected', 'withdrawn'],
  callback: ['booked', 'not_selected', 'withdrawn'],
  booked: [],
  not_selected: [],
  withdrawn: [],
};

/** Talent may only withdraw; the casting side moves everything else. */
export function canTransition(from: ApplicationStatus, to: ApplicationStatus, actor: Role): boolean {
  if (!NEXT[from].includes(to)) return false;
  if (to === 'withdrawn') return actor === 'talent';
  return actor === 'company' || actor === 'agency';
}

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  sent: 'Sent',
  viewed: 'Viewed',
  shortlisted: 'Shortlisted',
  callback: 'Callback',
  booked: 'Booked',
  not_selected: 'Not this time',
  withdrawn: 'Withdrawn',
};

export function isOpenStatus(s: ApplicationStatus): boolean {
  return NEXT[s].length > 0;
}

/* ---------- Money and terms ---------- */

export function formatSgd(cents: number): string {
  const dollars = cents / 100;
  const whole = Number.isInteger(dollars);
  return 'S$' + dollars.toLocaleString('en-SG', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

const UNIT: Record<CastingRole['feeUnit'], string> = {
  day: 'per shoot day',
  half_day: 'half day',
  project: 'for the job',
  hour: 'per hour',
};

/** The line under a fee, e.g. "half day, before 20% agency fee". */
export function feeNote(role: Pick<CastingRole, 'feeUnit' | 'feeNote'>, casting: Pick<Casting, 'agencyCommissionPct'>): string {
  const parts = [role.feeNote ?? UNIT[role.feeUnit]];
  if (casting.agencyCommissionPct) parts.push(`before ${casting.agencyCommissionPct}% agency fee`);
  return parts.join(', ');
}

/** What the talent takes home after the posting agency's commission, in cents. */
export function netFeeCents(feeCents: number, commissionPct = 0): number {
  return Math.round(feeCents * (1 - commissionPct / 100));
}

const MEDIA: Record<UsageTerms['media'][number], string> = {
  tv: 'TV',
  online: 'Online',
  social: 'Social',
  ooh: 'Outdoor',
  print: 'Print',
  cinema: 'Cinema',
};

/** Short usage line for cards, e.g. "SG · 12 mo". */
export function usageShort(u: UsageTerms): string {
  return `${u.territory} · ${u.durationMonths} mo`;
}

/** Long usage line, e.g. "TV and online, Singapore, 12 months". */
export function usageLong(u: UsageTerms): string {
  const media = u.media.map((m) => MEDIA[m]);
  const list = media.length > 1 ? `${media.slice(0, -1).join(', ')} and ${media.at(-1)!.toLowerCase()}` : media[0] ?? '';
  const territory = u.territory === 'SG' ? 'Singapore' : u.territory;
  return `${list}, ${territory}, ${u.durationMonths} months`;
}

/** Name talent see for the client of an agency-posted casting. */
export function clientLabel(c: Pick<Casting, 'clientName' | 'clientHidden' | 'clientDescriptor'>): string | undefined {
  if (!c.clientName) return undefined;
  return c.clientHidden ? c.clientDescriptor ?? 'A confidential client' : c.clientName;
}

/* ---------- Fit ---------- */

/** Short reasons a role suits this talent, shown on casting cards. */
export function fitReasons(
  role: Pick<CastingRole, 'ageMin' | 'ageMax' | 'shootDates' | 'languages'>,
  talent: Pick<TalentProfile, 'playingAgeMin' | 'playingAgeMax' | 'languages'>,
  availability: Pick<AvailabilityDay, 'date' | 'state'>[],
): string[] {
  const reasons: string[] = [];
  const booked = new Set(availability.filter((d) => d.state === 'booked').map((d) => d.date));
  if (role.shootDates.length && role.shootDates.every((d) => !booked.has(d))) reasons.push('Free that day');
  const overlapsAge = talent.playingAgeMin <= role.ageMax && talent.playingAgeMax >= role.ageMin;
  if (overlapsAge) reasons.push(`Playing age ${talent.playingAgeMin}–${talent.playingAgeMax}`);
  for (const lang of role.languages ?? []) {
    if (talent.languages.includes(lang)) reasons.push(lang);
  }
  return reasons;
}

/** Dates in `dates` the talent is already booked on. */
export function clashes(dates: string[], availability: Pick<AvailabilityDay, 'date' | 'state'>[]): string[] {
  const booked = new Set(availability.filter((d) => d.state === 'booked').map((d) => d.date));
  return dates.filter((d) => booked.has(d));
}
