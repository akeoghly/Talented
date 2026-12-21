/** Shared domain types. Money is in Singapore cents; calendar dates are YYYY-MM-DD strings. */

export type Role = 'talent' | 'agency' | 'company';

export interface User {
  id: string;
  email: string;
  name: string;
  /** Roles this account has turned on. One account can hold several. */
  roles: Role[];
  /** Talent confirm they're 18+ at sign-up with a full date of birth, but only the year is kept (F16). */
  birthYear?: number;
  /** Organisation the user acts for when in the agency or company role. */
  orgId?: string;
}

export type OrgKind = 'agency' | 'company';
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';

export interface Org {
  id: string;
  kind: OrgKind;
  name: string;
  /** Singapore Unique Entity Number, checked against ACRA before verification. */
  uen: string;
  verification: VerificationStatus;
  /** Agencies: work categories they represent talent for. */
  divisions?: Category[];
}

export type Category = 'tvc' | 'ecom' | 'print' | 'kol' | 'event' | 'film' | 'fashion' | 'hosting';

export type WorkType = 'acting' | 'modelling' | 'voiceover' | 'hosting' | 'extras' | 'kol';

export interface TalentProfile {
  userId: string;
  displayName: string;
  /** Playing age range shown on the comp card. */
  playingAgeMin: number;
  playingAgeMax: number;
  heightCm?: number;
  languages: string[];
  workTypes: WorkType[];
  /** Region, never a street address. */
  region: string;
  bio?: string;
  photoCount: number;
  hasReel: boolean;
  /** Tone index for placeholder portraits (0–5). */
  tone: number;
  /** Visible to verified agencies in Scout. Off unless the talent turns it on. */
  openToRepresentation?: boolean;
}

/** How an agency wants direct applications from one of its talent handled. */
export type DirectRule = 'cc_me' | 'through_me' | 'freelance_outside_divisions';

export interface Representation {
  talentId: string;
  agencyId: string;
  /** Categories the agency represents this talent for. Empty means all. */
  divisions: Category[];
  directRule: DirectRule;
  status: 'active' | 'ended';
  /** Agent-only notes, never shown to the talent or clients. */
  notes?: string;
}

export interface UsageTerms {
  media: Array<'tv' | 'online' | 'social' | 'ooh' | 'print' | 'cinema'>;
  territory: string;
  durationMonths: number;
  /** e.g. "No other telco ads for 12 months". Empty when none. */
  exclusivity?: string;
}

/**
 * Who may apply to a role.
 * - open: anyone; represented talent are linked to their agency (default)
 * - agency_only: agencies submit; talent cannot apply directly
 * - direct_only: talent apply themselves
 * - roster_only: agency-posted, only the posting agency's roster
 * - roster_and_freelancers: agency-posted, roster plus unrepresented talent
 */
export type ApplicationMode = 'open' | 'agency_only' | 'direct_only' | 'roster_only' | 'roster_and_freelancers';

export type FeeUnit = 'day' | 'half_day' | 'project' | 'hour';

export interface CastingRole {
  id: string;
  castingId: string;
  name: string;
  description?: string;
  ageMin: number;
  ageMax: number;
  /** Talent fee in cents, before any agency commission. */
  feeCents: number;
  feeUnit: FeeUnit;
  feeNote?: string;
  /** YYYY-MM-DD dates the talent must be free. */
  shootDates: string[];
  fittingDate?: string;
  applicationMode: ApplicationMode;
  languages?: string[];
  screeningQuestion?: string;
  selfTape: 'none' | 'optional' | 'required';
}

export type CastingStatus = 'draft' | 'open' | 'closed';

export interface Casting {
  id: string;
  postedByOrgId: string;
  posterType: OrgKind;
  /** Agency-posted castings: the client the agency is casting for. */
  clientName?: string;
  /** Hide the client's name from talent ("a skincare brand"). */
  clientHidden?: boolean;
  clientDescriptor?: string;
  title: string;
  category: Category;
  status: CastingStatus;
  /** ISO timestamp. */
  closesAt: string;
  usage: UsageTerms;
  location: string;
  /** Agency-posted castings: commission shown to talent next to the fee. */
  agencyCommissionPct?: number;
  featured?: boolean;
  createdAt: string;
}

export type ApplicationStatus =
  | 'sent'
  | 'viewed'
  | 'shortlisted'
  | 'callback'
  | 'booked'
  | 'not_selected'
  | 'withdrawn';

export interface ApplicationEvent {
  status: ApplicationStatus;
  at: string;
  byUserId: string;
  note?: string;
}

export interface Application {
  id: string;
  roleId: string;
  castingId: string;
  talentId: string;
  /** How it arrived: talent applied, or an agency submitted them. */
  source: 'direct' | 'agency_submission';
  /** Agency the application is linked to (agency protection), if any. */
  agencyId?: string;
  status: ApplicationStatus;
  answer?: string;
  confirmedDates: string[];
  selfTapeUrl?: string;
  history: ApplicationEvent[];
  createdAt: string;
}

export type AvailabilityState = 'booked' | 'hold' | 'free';

export interface AvailabilityDay {
  talentId: string;
  date: string;
  state: AvailabilityState;
  note?: string;
}

export interface PackageVisibility {
  photos: boolean;
  sizes: boolean;
  reels: boolean;
  rates: boolean;
}

export interface TalentPackage {
  id: string;
  agencyId: string;
  title: string;
  clientName: string;
  talentIds: string[];
  show: PackageVisibility;
  /** Unguessable link token; the link needs no account. */
  token: string;
  expiresAt: string;
  createdAt: string;
}

export type ThreadKind = 'casting' | 'representation';

export interface Thread {
  id: string;
  kind: ThreadKind;
  castingId?: string;
  subject: string;
  /** User ids who can read the thread (the talent's agency is added automatically). */
  participantIds: string[];
  createdAt: string;
}

export type MessageKind = 'text' | 'status' | 'callback_invite';

export interface CallbackInvite {
  date: string;
  time: string;
  durationMinutes: number;
  area: string;
  /** Revealed to the talent only after they confirm. */
  address: string;
  state: 'pending' | 'confirmed' | 'declined';
}

export interface Message {
  id: string;
  threadId: string;
  senderId: string;
  kind: MessageKind;
  body: string;
  invite?: CallbackInvite;
  /** Held back from the recipient until trust and safety review it. */
  held: boolean;
  heldReasons?: string[];
  createdAt: string;
}
