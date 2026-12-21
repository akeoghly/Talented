import { describe, expect, it } from 'vitest';
import {
  ageOn, canAgencySubmit, canTransition, clashes, clientLabel, decideDirectApplication, feeNote, fitReasons,
  formatSgd, isAdult, isPlausibleUen, netFeeCents, usageLong, usageShort,
} from './rules';
import { screenMessage } from './safety';
import { castingInputSchema } from './schemas';
import { buildSeed } from './seed';

describe('age', () => {
  it('counts birthdays correctly', () => {
    expect(ageOn('2008-12-17', '2026-12-16')).toBe(17);
    expect(ageOn('2008-12-16', '2026-12-16')).toBe(18);
    expect(isAdult('2008-12-17', '2026-12-16')).toBe(false);
    expect(isAdult('2008-12-16', '2026-12-16')).toBe(true);
  });
});

describe('UEN format', () => {
  it.each(['53012345D', '201912345K', 'T09LL0001B', ' 201912345k '])('accepts %s', (u) => expect(isPlausibleUen(u)).toBe(true));
  it.each(['12345', '2019123456', 'ABCDEFGHI', 'T09L0001B'])('rejects %s', (u) => expect(isPlausibleUen(u)).toBe(false));
});

describe('direct applications and agency protection', () => {
  const company = { postedByOrgId: 'org_co', posterType: 'company' as const, category: 'tvc' as const };
  const agencyPosted = { postedByOrgId: 'org_a', posterType: 'agency' as const, category: 'ecom' as const };
  const rep = (over: object = {}) => ({ agencyId: 'org_a', divisions: [], directRule: 'cc_me' as const, status: 'active' as const, ...over });

  it('lets freelancers apply to open roles without an agency', () => {
    expect(decideDirectApplication({ role: { applicationMode: 'open' }, casting: company })).toEqual({ allowed: true, source: 'direct' });
  });

  it('links represented talent to their agency', () => {
    expect(decideDirectApplication({ role: { applicationMode: 'open' }, casting: company, representation: rep() }))
      .toEqual({ allowed: true, source: 'direct', linkedAgencyId: 'org_a' });
  });

  it('sends "through me" talent to their agent', () => {
    expect(decideDirectApplication({ role: { applicationMode: 'open' }, casting: company, representation: rep({ directRule: 'through_me' }) }))
      .toEqual({ allowed: false, reason: 'through_agent' });
  });

  it('lets talent freelance outside their agency’s divisions when allowed', () => {
    const r = rep({ divisions: ['fashion'], directRule: 'freelance_outside_divisions' });
    expect(decideDirectApplication({ role: { applicationMode: 'open' }, casting: company, representation: r })).toEqual({ allowed: true, source: 'direct' });
    // inside the division, still linked
    expect(decideDirectApplication({ role: { applicationMode: 'open' }, casting: { ...company, category: 'fashion' }, representation: r }))
      .toEqual({ allowed: true, source: 'direct', linkedAgencyId: 'org_a' });
  });

  it('ignores ended representation', () => {
    expect(decideDirectApplication({ role: { applicationMode: 'open' }, casting: company, representation: rep({ status: 'ended', directRule: 'through_me' }) }))
      .toEqual({ allowed: true, source: 'direct' });
  });

  it('blocks direct applications to agency-only roles', () => {
    expect(decideDirectApplication({ role: { applicationMode: 'agency_only' }, casting: company })).toEqual({ allowed: false, reason: 'agency_only' });
  });

  it('handles agency-posted roster rules', () => {
    const own = rep();
    const other = rep({ agencyId: 'org_b' });
    expect(decideDirectApplication({ role: { applicationMode: 'roster_only' }, casting: agencyPosted, representation: own }))
      .toEqual({ allowed: true, source: 'direct', linkedAgencyId: 'org_a' });
    expect(decideDirectApplication({ role: { applicationMode: 'roster_only' }, casting: agencyPosted })).toEqual({ allowed: false, reason: 'roster_only' });
    // a freelancer is managed by the posting agency for this job
    expect(decideDirectApplication({ role: { applicationMode: 'roster_and_freelancers' }, casting: agencyPosted }))
      .toEqual({ allowed: true, source: 'direct', linkedAgencyId: 'org_a' });
    expect(decideDirectApplication({ role: { applicationMode: 'roster_and_freelancers' }, casting: agencyPosted, representation: other }))
      .toEqual({ allowed: false, reason: 'other_agency' });
  });

  it('decides which agencies may submit', () => {
    expect(canAgencySubmit('open', 'org_b', company)).toBe(true);
    expect(canAgencySubmit('direct_only', 'org_b', company)).toBe(false);
    expect(canAgencySubmit('roster_only', 'org_a', agencyPosted)).toBe(true);
    expect(canAgencySubmit('roster_only', 'org_b', agencyPosted)).toBe(false);
  });
});

describe('application stages', () => {
  it('only lets talent withdraw and only the casting side move stages', () => {
    expect(canTransition('sent', 'withdrawn', 'talent')).toBe(true);
    expect(canTransition('sent', 'shortlisted', 'talent')).toBe(false);
    expect(canTransition('sent', 'shortlisted', 'company')).toBe(true);
    expect(canTransition('shortlisted', 'booked', 'agency')).toBe(true);
    expect(canTransition('booked', 'not_selected', 'company')).toBe(false);
    expect(canTransition('sent', 'withdrawn', 'company')).toBe(false);
  });
});

describe('money and usage', () => {
  it('formats fees', () => {
    expect(formatSgd(150000)).toBe('S$1,500');
    expect(formatSgd(45050)).toBe('S$450.50');
    expect(netFeeCents(45000, 20)).toBe(36000);
  });
  it('writes fee notes with commission', () => {
    expect(feeNote({ feeUnit: 'half_day' }, { agencyCommissionPct: 20 })).toBe('half day, before 20% agency fee');
    expect(feeNote({ feeUnit: 'day', feeNote: 'for 1 shoot day + fitting' }, {})).toBe('for 1 shoot day + fitting');
  });
  it('summarises usage', () => {
    const u = { media: ['tv', 'online'] as Array<'tv' | 'online'>, territory: 'SG', durationMonths: 12 };
    expect(usageShort(u)).toBe('SG · 12 mo');
    expect(usageLong(u)).toBe('TV and online, Singapore, 12 months');
  });
  it('hides client names when asked', () => {
    expect(clientLabel({ clientName: 'Lumière Skin', clientHidden: true, clientDescriptor: 'a skincare brand' })).toBe('a skincare brand');
    expect(clientLabel({ clientName: 'Lumière Skin' })).toBe('Lumière Skin');
  });
});

describe('fit and calendar', () => {
  it('explains why a role fits', () => {
    const reasons = fitReasons(
      { ageMin: 30, ageMax: 40, shootDates: ['2027-01-13'], languages: ['Mandarin'] },
      { playingAgeMin: 32, playingAgeMax: 38, languages: ['English', 'Mandarin'] },
      [{ date: '2027-01-15', state: 'booked' }],
    );
    expect(reasons).toEqual(['Free that day', 'Playing age 32–38', 'Mandarin']);
    expect(clashes(['2027-01-15', '2027-01-20'], [{ date: '2027-01-15', state: 'booked' }])).toEqual(['2027-01-15']);
  });
});

describe('message screening', () => {
  it('holds fee and off-platform payment requests', () => {
    expect(screenMessage('Please pay the $150 portfolio shoot fee by PayNow to me first').hold).toBe(true);
    expect(screenMessage('There is a small registration fee to join our agency').hold).toBe(true);
    expect(screenMessage('A refundable deposit secures your slot').hold).toBe(true);
  });
  it('lets normal casting talk through', () => {
    expect(screenMessage('Just bring a white collared shirt.').hold).toBe(false);
    expect(screenMessage('The fee is S$1,500 for the day, paid by the production 30 days after the shoot.').hold).toBe(false);
    expect(screenMessage('Can you WhatsApp me your measurements?').hold).toBe(false);
  });
});

describe('schemas and seed', () => {
  it('requires a descriptor for hidden clients', () => {
    const base = {
      title: 'Lookbook', category: 'ecom', clientName: 'Lumière Skin', clientHidden: true, closesAt: '2027-01-10T07:00:00.000Z',
      usage: { media: ['online'], territory: 'SG', durationMonths: 6 }, location: 'Kallang',
      roles: [{ name: 'Model', ageMin: 20, ageMax: 28, feeCents: 45000, feeUnit: 'half_day', shootDates: ['2027-01-18'], applicationMode: 'open', selfTape: 'none' }],
    };
    expect(castingInputSchema.safeParse(base).success).toBe(false);
    expect(castingInputSchema.safeParse({ ...base, clientDescriptor: 'a skincare brand' }).success).toBe(true);
  });

  it('builds consistent demo data', () => {
    const s = buildSeed('2026-12-16');
    const ids = new Set(s.users.map((u) => u.id));
    for (const p of s.profiles) expect(ids.has(p.userId)).toBe(true);
    for (const a of s.applications) expect(s.roles.some((r) => r.id === a.roleId && r.castingId === a.castingId)).toBe(true);
    for (const t of s.users.filter((u) => u.roles.includes('talent'))) expect(isAdult(`${t.birthYear}-12-31`, '2026-12-16')).toBe(true);
    expect(s.messages.filter((m) => m.held).every((m) => screenMessage(m.body).hold)).toBe(true);
  });
});

describe('self-tape links (F10)', () => {
  it('allows https links on known video hosts only', async () => {
    const { selfTapeHost, applySchema } = await import('./schemas');
    expect(selfTapeHost('https://youtu.be/abc123')).toBe('youtu.be');
    expect(selfTapeHost('https://vimeo.com/123')).toBe('vimeo.com');
    expect(selfTapeHost('https://drive.google.com/file/d/x/view')).toBe('drive.google.com');
    for (const bad of [
      'http://youtu.be/abc', 'https://youtube.com.evil.sg/x', 'https://evil.sg/?u=youtube.com', 'javascript' + ':alert(1)',
      'https://user:pw@youtu.be/x', 'https://youtu.be:8443/x', 'https://docs.google.com/forms/x', 'not a url',
    ]) expect(selfTapeHost(bad)).toBeNull();
    expect(applySchema.safeParse({ roleId: 'r', confirmedDates: [], selfTapeUrl: 'https://evil.sg/tape' }).success).toBe(false);
  });
});
