/**
 * Demo data matching the design canvas. All people and companies are fictional.
 * Dates are relative to `today` so the demo always looks current.
 */
import type {
  Application,
  ApplicationStatus,
  AvailabilityDay,
  Casting,
  CastingRole,
  Message,
  Org,
  Representation,
  TalentPackage,
  TalentProfile,
  Thread,
  User,
} from './types';

export interface SeedData {
  users: User[];
  orgs: Org[];
  profiles: TalentProfile[];
  representations: Representation[];
  castings: Casting[];
  roles: CastingRole[];
  applications: Application[];
  availability: AvailabilityDay[];
  packages: TalentPackage[];
  threads: Thread[];
  messages: Message[];
}

export const DEMO_ACCOUNTS = {
  talent: 'daniel@example.com',
  agency: 'amanda@example.com',
  company: 'grace@example.com',
} as const;

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildSeed(today: string): SeedData {
  const day = (n: number) => addDays(today, n);
  const at = (n: number, hour = 10) => `${day(n)}T${String(hour).padStart(2, '0')}:00:00.000Z`;

  const orgs: Org[] = [
    { id: 'org_starlight', kind: 'agency', name: 'Starlight Talent', uen: '201812345K', verification: 'verified', divisions: ['tvc', 'ecom', 'print', 'fashion', 'kol'] },
    { id: 'org_bloom', kind: 'agency', name: 'Bloom Models', uen: '201634567H', verification: 'verified', divisions: ['fashion', 'print', 'ecom'] },
    { id: 'org_northbay', kind: 'company', name: 'Northbay Films', uen: '201598765M', verification: 'verified' },
    { id: 'org_skyline', kind: 'company', name: 'Skyline Creative', uen: '53312345D', verification: 'verified' },
    { id: 'org_starsearch', kind: 'company', name: 'Star Search Asia', uen: '53998877X', verification: 'unverified' },
  ];

  const talent: Array<[string, string, string, Omit<TalentProfile, 'userId' | 'displayName'>]> = [
    ['u_daniel', 'Daniel Lim', '1993-05-02', { playingAgeMin: 32, playingAgeMax: 38, heightCm: 178, languages: ['English', 'Mandarin'], workTypes: ['acting', 'modelling'], region: 'East', bio: 'Warm, natural screen presence. Comfortable with dialogue in English and Mandarin.', photoCount: 8, hasReel: true, tone: 0 }],
    ['u_mei', 'Mei Lin Tan', '1997-11-20', { playingAgeMin: 24, playingAgeMax: 30, heightCm: 165, languages: ['English', 'Mandarin', 'Hokkien'], workTypes: ['acting', 'hosting'], region: 'Central', photoCount: 6, hasReel: true, tone: 3 }],
    ['u_arjun', 'Arjun Nair', '1992-02-14', { playingAgeMin: 28, playingAgeMax: 35, heightCm: 176, languages: ['English', 'Tamil'], workTypes: ['acting'], region: 'West', photoCount: 5, hasReel: false, tone: 1 }],
    ['u_chloe', 'Chloe Ng', '2001-07-09', { playingAgeMin: 20, playingAgeMax: 26, heightCm: 170, languages: ['English', 'Mandarin'], workTypes: ['modelling'], region: 'North-East', photoCount: 12, hasReel: false, tone: 2 }],
    ['u_hafiz', 'Hafiz Rahman', '1990-09-30', { playingAgeMin: 30, playingAgeMax: 38, heightCm: 180, languages: ['English', 'Malay'], workTypes: ['acting', 'voiceover'], region: 'North', photoCount: 7, hasReel: true, tone: 5 }],
    ['u_priya', 'Priya Menon', '1995-04-18', { playingAgeMin: 26, playingAgeMax: 32, heightCm: 163, languages: ['English', 'Tamil', 'Hindi'], workTypes: ['acting', 'modelling'], region: 'Central', photoCount: 4, hasReel: false, tone: 4 }],
    ['u_siti', 'Siti Aisyah', '2000-01-25', { playingAgeMin: 22, playingAgeMax: 28, heightCm: 168, languages: ['English', 'Malay'], workTypes: ['modelling', 'kol'], region: 'East', photoCount: 9, hasReel: true, tone: 3, openToRepresentation: true }],
    ['u_ravi', 'Ravi Kumar', '1988-12-03', { playingAgeMin: 34, playingAgeMax: 42, heightCm: 174, languages: ['English', 'Tamil'], workTypes: ['acting', 'extras'], region: 'West', photoCount: 5, hasReel: true, tone: 4, openToRepresentation: true }],
    ['u_junwei', 'Jun Wei Ong', '1994-06-11', { playingAgeMin: 28, playingAgeMax: 34, heightCm: 182, languages: ['English', 'Mandarin'], workTypes: ['modelling', 'acting'], region: 'Central', photoCount: 10, hasReel: true, tone: 2 }],
    ['u_faizal', 'Faizal Ismail', '1991-03-08', { playingAgeMin: 30, playingAgeMax: 38, heightCm: 175, languages: ['English', 'Malay'], workTypes: ['acting'], region: 'North', photoCount: 6, hasReel: true, tone: 5, openToRepresentation: true }],
  ];

  const users: User[] = [
    ...talent.map(([id, name, dob]) => ({ id, name, email: `${id.slice(2)}@example.com`, roles: ['talent' as const], birthYear: Number(dob.slice(0, 4)) })),
    { id: 'u_amanda', name: 'Amanda Tay', email: DEMO_ACCOUNTS.agency, roles: ['agency'], orgId: 'org_starlight' },
    { id: 'u_grace', name: 'Grace Koh', email: DEMO_ACCOUNTS.company, roles: ['company'], orgId: 'org_northbay' },
    { id: 'u_kelvin', name: 'Kelvin Ho', email: 'kelvin@example.com', roles: ['company'], orgId: 'org_skyline' },
    { id: 'u_starsearch', name: 'Star Search Asia', email: 'scout@example.com', roles: ['company'], orgId: 'org_starsearch' },
  ];

  const profiles: TalentProfile[] = talent.map(([userId, displayName, , p]) => ({ userId, displayName, ...p }));

  const representations: Representation[] = [
    { talentId: 'u_daniel', agencyId: 'org_starlight', divisions: [], directRule: 'cc_me', status: 'active', notes: 'Great with kids on set. Prefers shoots after 9 am.' },
    { talentId: 'u_mei', agencyId: 'org_starlight', divisions: [], directRule: 'cc_me', status: 'active' },
    { talentId: 'u_arjun', agencyId: 'org_starlight', divisions: [], directRule: 'cc_me', status: 'active' },
    { talentId: 'u_chloe', agencyId: 'org_starlight', divisions: ['fashion', 'ecom'], directRule: 'freelance_outside_divisions', status: 'active' },
    { talentId: 'u_hafiz', agencyId: 'org_starlight', divisions: [], directRule: 'through_me', status: 'active' },
    { talentId: 'u_priya', agencyId: 'org_starlight', divisions: [], directRule: 'cc_me', status: 'active' },
    { talentId: 'u_junwei', agencyId: 'org_bloom', divisions: [], directRule: 'cc_me', status: 'active' },
  ];

  const castings: Casting[] = [
    { id: 'c_telco', postedByOrgId: 'org_northbay', posterType: 'company', title: 'Telco family TVC', category: 'tvc', status: 'open', closesAt: at(1, 15), usage: { media: ['tv', 'online'], territory: 'SG', durationMonths: 12, exclusivity: 'No other telco ads for 12 months' }, location: 'Studio in Jurong East', createdAt: at(-6) },
    { id: 'c_lookbook', postedByOrgId: 'org_starlight', posterType: 'agency', clientName: 'Lumière Skin', clientHidden: true, clientDescriptor: 'a skincare brand', title: 'Skincare e-com lookbook', category: 'ecom', status: 'open', closesAt: at(5, 15), usage: { media: ['online', 'social'], territory: 'SG', durationMonths: 6 }, location: 'Kallang', agencyCommissionPct: 20, createdAt: at(-2) },
    { id: 'c_bank', postedByOrgId: 'org_northbay', posterType: 'company', title: 'Bank TVC', category: 'tvc', status: 'open', closesAt: at(-1, 15), usage: { media: ['tv', 'online', 'ooh'], territory: 'SG', durationMonths: 12, exclusivity: 'No other bank ads for 12 months' }, location: 'Tanjong Pagar', createdAt: at(-14) },
    { id: 'c_airline', postedByOrgId: 'org_skyline', posterType: 'company', title: 'Airline print campaign', category: 'print', status: 'open', closesAt: at(9, 15), usage: { media: ['print', 'ooh', 'online'], territory: 'SG, MY', durationMonths: 24 }, location: 'Changi', createdAt: at(-1) },
    { id: 'c_hotel', postedByOrgId: 'org_northbay', posterType: 'company', title: 'Hotel opening night', category: 'event', status: 'open', closesAt: at(12, 15), usage: { media: ['social'], territory: 'SG', durationMonths: 3 }, location: 'Sentosa', createdAt: at(-3) },
  ];

  const roles: CastingRole[] = [
    { id: 'r_dad', castingId: 'c_telco', name: 'Young dad, 30–40', description: 'Warm, natural dad for a family mobile plan commercial. Mostly non-speaking, with one short line in Mandarin.', ageMin: 30, ageMax: 40, feeCents: 150000, feeUnit: 'day', feeNote: 'for 1 shoot day + fitting', shootDates: [day(28)], fittingDate: day(25), applicationMode: 'open', languages: ['Mandarin'], screeningQuestion: 'Have you been in a telco ad in the last 12 months?', selfTape: 'optional' },
    { id: 'r_mum', castingId: 'c_telco', name: 'Young mum, 28–36', description: 'Relaxed, funny mum. Speaking role in English.', ageMin: 28, ageMax: 36, feeCents: 150000, feeUnit: 'day', feeNote: 'for 1 shoot day + fitting', shootDates: [day(28)], fittingDate: day(25), applicationMode: 'open', screeningQuestion: 'Have you been in a telco ad in the last 12 months?', selfTape: 'optional' },
    { id: 'r_lookbook', castingId: 'c_lookbook', name: 'Lookbook model, 20–28', description: 'Fresh, natural skin. Light make-up only.', ageMin: 20, ageMax: 28, feeCents: 45000, feeUnit: 'half_day', shootDates: [day(33)], applicationMode: 'roster_and_freelancers', selfTape: 'none' },
    { id: 'r_bank', castingId: 'c_bank', name: 'Young professional, 25–33', ageMin: 25, ageMax: 33, feeCents: 120000, feeUnit: 'day', shootDates: [day(10)], applicationMode: 'open', selfTape: 'optional' },
    { id: 'r_crew', castingId: 'c_airline', name: 'Cabin crew, 22–30', ageMin: 22, ageMax: 30, feeCents: 80000, feeUnit: 'day', shootDates: [day(21), day(22)], applicationMode: 'agency_only', selfTape: 'none' },
    { id: 'r_host', castingId: 'c_hotel', name: 'Event host, 25–40', description: 'Bilingual host for a two-hour opening.', ageMin: 25, ageMax: 40, feeCents: 60000, feeUnit: 'project', feeNote: 'for a 2-hour event', shootDates: [day(30)], applicationMode: 'direct_only', languages: ['Mandarin'], selfTape: 'required' },
  ];

  const app = (
    id: string, roleId: string, castingId: string, talentId: string, source: Application['source'], agencyId: string | undefined,
    path: ApplicationStatus[], daysAgo: number, byUserId: string,
  ): Application => ({
    id, roleId, castingId, talentId, source, agencyId,
    status: path.at(-1)!,
    confirmedDates: [],
    history: path.map((status, i) => ({ status, at: at(-daysAgo + i), byUserId: i === 0 ? byUserId : 'u_grace' })),
    createdAt: at(-daysAgo),
  });

  const applications: Application[] = [
    app('a_daniel_bank', 'r_bank', 'c_bank', 'u_daniel', 'direct', 'org_starlight', ['sent', 'viewed', 'shortlisted', 'callback'], 9, 'u_daniel'),
    app('a_arjun_dad', 'r_dad', 'c_telco', 'u_arjun', 'direct', 'org_starlight', ['sent', 'viewed'], 3, 'u_arjun'),
    app('a_mei_mum', 'r_mum', 'c_telco', 'u_mei', 'agency_submission', 'org_starlight', ['sent'], 2, 'u_amanda'),
    app('a_ravi_dad', 'r_dad', 'c_telco', 'u_ravi', 'direct', undefined, ['sent'], 2, 'u_ravi'),
    app('a_junwei_dad', 'r_dad', 'c_telco', 'u_junwei', 'agency_submission', 'org_bloom', ['sent', 'viewed', 'shortlisted'], 4, 'u_junwei'),
    app('a_faizal_dad', 'r_dad', 'c_telco', 'u_faizal', 'direct', undefined, ['sent', 'viewed', 'shortlisted'], 4, 'u_faizal'),
    app('a_siti_look', 'r_lookbook', 'c_lookbook', 'u_siti', 'direct', 'org_starlight', ['sent', 'shortlisted'], 1, 'u_siti'),
  ];

  const availability: AvailabilityDay[] = [
    { talentId: 'u_daniel', date: day(2), state: 'hold', note: 'Callback' },
    { talentId: 'u_daniel', date: day(5), state: 'booked', note: 'Skincare ad' },
    { talentId: 'u_daniel', date: day(6), state: 'booked', note: 'Skincare ad' },
    { talentId: 'u_mei', date: day(1), state: 'hold' },
    { talentId: 'u_mei', date: day(3), state: 'free' },
    { talentId: 'u_arjun', date: day(0), state: 'booked' },
    { talentId: 'u_arjun', date: day(1), state: 'booked' },
    { talentId: 'u_chloe', date: day(4), state: 'hold' },
    { talentId: 'u_hafiz', date: day(3), state: 'booked' },
    { talentId: 'u_hafiz', date: day(4), state: 'booked' },
  ];

  const packages: TalentPackage[] = [
    { id: 'p_lumiere', agencyId: 'org_starlight', title: 'Lumière Skin · lead options', clientName: 'Lumière Skin', talentIds: ['u_chloe', 'u_mei', 'u_siti', 'u_priya'], show: { photos: true, sizes: true, reels: true, rates: false }, token: 'demo-lumiere-7f3k9q', expiresAt: at(14), createdAt: at(-1) },
  ];

  const threads: Thread[] = [
    { id: 't_bank', kind: 'casting', castingId: 'c_bank', subject: 'Bank TVC · Young professional', participantIds: ['u_daniel', 'u_grace', 'u_amanda'], createdAt: at(-9) },
    { id: 't_rep', kind: 'representation', subject: 'Starlight Talent', participantIds: ['u_daniel', 'u_amanda'], createdAt: at(-30) },
    { id: 't_scam', kind: 'casting', subject: 'New face search', participantIds: ['u_daniel', 'u_starsearch'], createdAt: at(-1) },
  ];

  const msg = (id: string, threadId: string, senderId: string, kind: Message['kind'], body: string, daysAgo: number, hour: number, extra: Partial<Message> = {}): Message => ({
    id, threadId, senderId, kind, body, held: false, createdAt: at(-daysAgo, hour), ...extra,
  });

  const messages: Message[] = [
    msg('m1', 't_bank', 'u_daniel', 'status', 'You applied', 9, 9),
    msg('m2', 't_bank', 'u_grace', 'status', 'Shortlisted', 1, 9),
    msg('m3', 't_bank', 'u_grace', 'text', 'Hi Daniel, you’re on our shortlist! Can you come in for a callback?', 1, 10),
    msg('m4', 't_bank', 'u_grace', 'callback_invite', 'Callback invite', 1, 10, {
      invite: { date: day(2), time: '14:30', durationMinutes: 30, area: 'Tanjong Pagar', address: '10 Anson Road, #22-01, Singapore 079903', state: 'pending' },
    }),
    msg('m5', 't_bank', 'u_amanda', 'text', 'Great news! If fees come up, point them to me.', 1, 11),
    msg('m6', 't_bank', 'u_daniel', 'text', 'Thanks! Should I prepare anything?', 1, 12),
    msg('m7', 't_bank', 'u_grace', 'text', 'Just bring a white collared shirt.', 0, 1),
    msg('m8', 't_rep', 'u_amanda', 'text', 'Please update your calendar for next week when you can.', 2, 9),
    msg('m9', 't_scam', 'u_starsearch', 'text', 'Congrats, you are selected! To confirm, pay the $150 portfolio shoot fee by PayNow to me first.', 0, 2, {
      held: true, heldReasons: ['Paid portfolio shoot', 'Moves payment off the platform'],
    }),
  ];

  return { users, orgs, profiles, representations, castings, roles, applications, availability, packages, threads, messages };
}
