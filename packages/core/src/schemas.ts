import { z } from 'zod';
import { isPlausibleUen } from './rules';
import { contactDetailsIn } from './safety';
import { TERMS_VERSION } from './legal';

/**
 * Self-tape links (SECURITY.md F10). Only https links on video hosts that casting
 * teams already use, so a link can't lead to a look-alike sign-in page or malware.
 */
export const SELF_TAPE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'vimeo.com', 'player.vimeo.com', 'drive.google.com'] as const;

/** The host of an allowed self-tape link, or null when the link isn't allowed. */
export function selfTapeHost(value: string): string | null {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  return (SELF_TAPE_HOSTS as readonly string[]).includes(host) ? host : null;
}

export const selfTapeUrlSchema = z.string().trim().max(500)
  .refine((v) => selfTapeHost(v) !== null, { message: 'Use an https link from YouTube, Vimeo or Google Drive' });

export const WORK_TYPES = ['acting', 'modelling', 'voiceover', 'hosting', 'extras', 'kol'] as const;

/** Talent profile editing (B10). Everything an organisation sees on the comp card. */
export const talentProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  playingAgeMin: z.number().int().min(16).max(80),
  playingAgeMax: z.number().int().min(16).max(80),
  heightCm: z.number().int().min(120).max(230).nullable(),
  languages: z.array(z.string().trim().min(2).max(30)).min(1).max(8),
  workTypes: z.array(z.enum(WORK_TYPES)).min(1).max(WORK_TYPES.length),
  region: z.string().trim().min(2).max(40),
  bio: z.string().trim().max(600).nullable(),
  openToRepresentation: z.boolean(),
}).superRefine((v, ctx) => {
  if (v.playingAgeMin > v.playingAgeMax) ctx.addIssue({ code: 'custom', path: ['playingAgeMax'], message: 'The top of the range can’t be below the bottom' });
  if (v.playingAgeMax - v.playingAgeMin > 15) ctx.addIssue({ code: 'custom', path: ['playingAgeMax'], message: 'Keep the playing age range within 15 years' });
  const found = v.bio ? contactDetailsIn(v.bio) : null;
  if (found) ctx.addIssue({ code: 'custom', path: ['bio'], message: `Your bio can’t include ${found}. People contact you through talented.` });
  if (new Set(v.languages.map((l) => l.toLowerCase())).size !== v.languages.length) ctx.addIssue({ code: 'custom', path: ['languages'], message: 'Each language once' });
});
export type TalentProfileInput = z.infer<typeof talentProfileSchema>;

export const talentSettingsSchema = z.object({
  /** Opt in to being found by verified agencies in Scout (F4). Off by default. */
  openToRepresentation: z.boolean(),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const signInSchema = z.object({
  email: z.email(),
});

export const verifyCodeSchema = z.object({
  email: z.email(),
  code: z.string().regex(/^\d{6}$/),
});

/** Sign-up records agreement to the current terms and privacy notice (legal.ts). */
const acceptedTerms = z.literal(TERMS_VERSION, { error: 'Please agree to the current terms of service and privacy notice.' });

export const talentSignUpSchema = z.object({
  name: z.string().trim().min(2).max(80),
  dateOfBirth: isoDate,
  workTypes: z.array(z.enum(WORK_TYPES)).min(1),
  languages: z.array(z.string().min(2).max(30)).min(1),
  region: z.string().trim().min(2).max(40),
  termsVersion: acceptedTerms,
});

export const orgSignUpSchema = z.object({
  kind: z.enum(['agency', 'company']),
  name: z.string().trim().min(2).max(120),
  uen: z.string().trim().refine(isPlausibleUen, 'That doesn’t look like a Singapore UEN'),
  termsVersion: acceptedTerms,
});

export const usageSchema = z.object({
  media: z.array(z.enum(['tv', 'online', 'social', 'ooh', 'print', 'cinema'])).min(1),
  territory: z.string().min(2).max(40),
  durationMonths: z.number().int().min(1).max(120),
  exclusivity: z.string().max(140).optional(),
});

export const roleInputSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().max(600).optional(),
    ageMin: z.number().int().min(18).max(99),
    ageMax: z.number().int().min(18).max(99),
    feeCents: z.number().int().min(0),
    feeUnit: z.enum(['day', 'half_day', 'project', 'hour']),
    feeNote: z.string().max(80).optional(),
    shootDates: z.array(isoDate).min(1),
    fittingDate: isoDate.optional(),
    applicationMode: z.enum(['open', 'agency_only', 'direct_only', 'roster_only', 'roster_and_freelancers']),
    languages: z.array(z.string()).optional(),
    screeningQuestion: z.string().max(200).optional(),
    selfTape: z.enum(['none', 'optional', 'required']),
  })
  .refine((r) => r.ageMax >= r.ageMin, { message: 'Age range is back to front', path: ['ageMax'] });

export const castingInputSchema = z
  .object({
    title: z.string().trim().min(3).max(100),
    category: z.enum(['tvc', 'ecom', 'print', 'kol', 'event', 'film', 'fashion', 'hosting']),
    clientName: z.string().trim().max(120).optional(),
    clientHidden: z.boolean().optional(),
    clientDescriptor: z.string().trim().max(60).optional(),
    closesAt: z.iso.datetime(),
    usage: usageSchema,
    location: z.string().trim().min(2).max(80),
    agencyCommissionPct: z.number().min(0).max(50).optional(),
    roles: z.array(roleInputSchema).min(1).max(10),
  })
  .refine((c) => !c.clientHidden || !!c.clientDescriptor, {
    message: 'Describe the hidden client, e.g. “a skincare brand”',
    path: ['clientDescriptor'],
  });

export const applySchema = z.object({
  roleId: z.string(),
  answer: z.string().max(500).optional(),
  confirmedDates: z.array(isoDate),
  selfTapeUrl: selfTapeUrlSchema.optional(),
});

export const submitSchema = z.object({
  roleId: z.string(),
  talentIds: z.array(z.string()).min(1).max(20),
  note: z.string().max(500).optional(),
});

export const statusChangeSchema = z.object({
  status: z.enum(['viewed', 'shortlisted', 'callback', 'booked', 'not_selected', 'withdrawn']),
  note: z.string().max(300).optional(),
});

export const packageInputSchema = z.object({
  title: z.string().trim().min(2).max(100),
  clientName: z.string().trim().min(2).max(120),
  talentIds: z.array(z.string()).min(1).max(30),
  show: z.object({ photos: z.boolean(), sizes: z.boolean(), reels: z.boolean(), rates: z.boolean() }),
  expiresInDays: z.number().int().min(1).max(60).default(14),
});

export const messageInputSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

export const availabilityInputSchema = z.object({
  days: z.array(z.object({ date: isoDate, state: z.enum(['booked', 'hold', 'free']), note: z.string().max(80).optional() })).max(120),
});

export type CastingInput = z.infer<typeof castingInputSchema>;
export type RoleInput = z.infer<typeof roleInputSchema>;
export type ApplyInput = z.infer<typeof applySchema>;
export type SubmitInput = z.infer<typeof submitSchema>;
export type PackageInput = z.input<typeof packageInputSchema>;
export type StatusChangeInput = z.infer<typeof statusChangeSchema>;
