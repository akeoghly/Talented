/** Shapes the API returns (see apps/api/src/routes). */
import type { ApplicationMode, ApplicationStatus, Category, Role, UsageTerms } from '@talented/core';

/** A photo link signed for 10 minutes (B6). */
export interface Photo { id: string; url: string; thumbUrl: string; width: number; height: number }

export interface Me {
  user: { id: string; email: string; name: string; roles: Role[]; deletionRequestedAt: string | null };
  profile: null | {
    userId: string; displayName: string; playingAgeMin: number; playingAgeMax: number; heightCm: number | null;
    languages: string[]; workTypes: string[]; region: string; bio: string | null; photoCount: number; hasReel: boolean; tone: number; openToRepresentation: boolean;
  };
  photos: Photo[];
  org: null | { id: string; kind: 'agency' | 'company'; name: string; verification: string };
  representation: null | { agencyId: string; agencyName: string; directRule: string };
}

export interface RoleView {
  id: string; name: string; description: string | null; ageMin: number; ageMax: number;
  fee: string; feeCents: number; feeNote: string; shootDates: string[]; fittingDate: string | null;
  applicationMode: ApplicationMode; languages: string[]; screeningQuestion: string | null; selfTape: 'none' | 'optional' | 'required';
  fit?: string[]; myApplication?: { id: string; status: ApplicationStatus } | null;
  canApply?: boolean; linkedAgency?: string | null; blockedReason?: string | null;
}

export interface CastingView {
  id: string; title: string; category: Category; status: string; closesAt: string; location: string;
  usage: UsageTerms; usageShort: string; usageLong: string; posterType: 'agency' | 'company'; postedByOrgId: string; posterName: string;
  posterVerified: boolean; client: string | null; agencyCommissionPct: number | null; featured: boolean; createdAt: string;
  roles: RoleView[];
}

export interface MyApplication {
  id: string; status: ApplicationStatus; statusLabel: string; source: string; createdAt: string;
  history: Array<{ status: ApplicationStatus; at: string }>;
  casting: Omit<CastingView, 'roles'>; role: RoleView;
}

export interface ThreadSummary {
  id: string; kind: 'casting' | 'representation'; subject: string; castingTitle: string | null;
  with: Array<{ id: string; name: string; orgKind: 'agency' | 'company' | null; verified: boolean }>;
  last: MessageView | null; unread: number; needsReply: boolean; heldOnly: boolean;
}

export interface MessageView {
  id: string; threadId: string; senderId: string; kind: 'text' | 'status' | 'callback_invite'; body: string;
  invite: null | { date: string; time: string; durationMinutes: number; area: string; address: string; state: 'pending' | 'confirmed' | 'declined' };
  held: boolean; heldReasons: string[] | null; createdAt: string;
}

export interface ThreadDetail {
  id: string; kind: string; subject: string; castingId: string | null;
  people: Array<{ id: string; name: string; org: string | null; orgKind: 'agency' | 'company' | null }>;
  messages: MessageView[];
  /** Organisations here that talented has suspended. */
  suspended: { names: string[]; nobodyLeft: boolean };
  /** People here the viewer can't message because of a block. */
  blocked: string[];
  blockedByMe: string[];
}

export interface OrgCasting extends CastingView {
  clientName: string | null;
  counts: { total: number; new: number; shortlisted: number };
}

export interface Applicant {
  id: string; roleId: string; status: ApplicationStatus; source: 'direct' | 'agency_submission';
  talent: { id: string; name: string; playingAgeMin: number; playingAgeMax: number; heightCm: number | null; languages: string[]; tone: number; hasReel: boolean; bio: string | null; photos: Photo[] };
  agency: { id: string; name: string } | null; hasSelfTape: boolean; selfTape: { url: string; host: string | null } | null; answer: string | null; threadId: string | null; createdAt: string;
}

export interface RosterWeek {
  from: string; to: string; dates: string[]; staleCount: number;
  talent: Array<{ id: string; name: string; tone: number; photo: string | null; divisions: Category[]; week: Array<'booked' | 'hold' | 'free' | null>; calendarStale: boolean; status: string | null }>;
}

export interface AgencyToday {
  agency: { id: string; name: string };
  needsReply: Array<{ applicationId: string; kind: 'callback' | 'direct_application'; talent: { id: string; name: string; tone: number; photo: string | null }; castingId: string; castingTitle: string; roleName: string; createdAt: string }>;
  inProgress: number;
  newCastings: Array<{ id: string; title: string; posterName: string; closesAt: string; roles: Array<{ id: string; name: string }> }>;
}

export interface RosterForRole {
  talentId: string; name: string; tone: number; photo: string | null; playingAgeMin: number; playingAgeMax: number; heightCm: number | null; languages: string[];
  fitsAge: boolean; clashes: string[]; holds: string[]; application: null | { status: ApplicationStatus; source: string };
}

export interface ScoutResult {
  id: string; name: string; tone: number; photo: string | null; playingAgeMin: number; playingAgeMax: number; heightCm: number | null;
  languages: string[]; workTypes: string[]; region: string; hasReel: boolean;
}

export interface RosterMember {
  profile: NonNullable<Me['profile']>;
  photos: Photo[];
  representation: { divisions: Category[]; directRule: string; notes: string | null };
  calendar: Array<{ date: string; state: 'booked' | 'hold' | 'free' | null; note: string | null }>;
  inProgress: Array<{ id: string; status: ApplicationStatus; statusLabel: string; castingTitle: string; roleName: string; source: string }>;
}

/** A client link the agency made (GET /packages). */
export interface PackageView {
  id: string; title: string; clientName: string; talentIds: string[]; url: string;
  expiresAt: string; createdAt: string; revokedAt: string | null; viewCount: number; lastViewedAt: string | null;
}

export interface ApplicantsResponse {
  casting: Omit<CastingView, 'roles'> & { clientName: string | null };
  roles: RoleView[];
  applicants: Applicant[];
}
