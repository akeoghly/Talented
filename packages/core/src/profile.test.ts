import { describe, expect, it } from 'vitest';
import { contactDetailsIn, talentProfileSchema } from './index';

const ok = {
  displayName: 'Mei Lin Tan', playingAgeMin: 24, playingAgeMax: 30, heightCm: 165,
  languages: ['English', 'Mandarin'], workTypes: ['acting'] as const, region: 'Central',
  bio: 'Trained in theatre. Comfortable with dialogue in English and Mandarin.', openToRepresentation: false,
};

describe('talent profile editing (B10)', () => {
  it('accepts a normal profile', () => {
    expect(talentProfileSchema.safeParse({ ...ok, workTypes: [...ok.workTypes] }).success).toBe(true);
  });

  it('keeps contact details out of the bio', () => {
    for (const [text, what] of [
      ['Email me at mei@example.com', 'an email address'],
      ['Call 9123 4567 for bookings', 'a phone number'],
      ['WhatsApp +65 81234567', 'a phone number'],
      ['See www.meilin.sg', 'a link'],
      ['Portfolio: https://example.com/me', 'a link'],
      ['Find me on Instagram', 'a social or messaging handle'],
      ['DM @meilin.acts', 'a social or messaging handle'],
    ] as const) expect(contactDetailsIn(text), text).toBe(what);
    expect(contactDetailsIn('Played the lead in a 2019 TVC for a bank; 165 cm, fluent Mandarin.')).toBeNull();
    const r = talentProfileSchema.safeParse({ ...ok, workTypes: ['acting'], bio: 'Text me 91234567' });
    expect(r.success).toBe(false);
  });

  it('checks the playing age range and repeated languages', () => {
    expect(talentProfileSchema.safeParse({ ...ok, workTypes: ['acting'], playingAgeMin: 30, playingAgeMax: 24 }).success).toBe(false);
    expect(talentProfileSchema.safeParse({ ...ok, workTypes: ['acting'], playingAgeMin: 18, playingAgeMax: 40 }).success).toBe(false);
    expect(talentProfileSchema.safeParse({ ...ok, workTypes: ['acting'], languages: ['English', 'english'] }).success).toBe(false);
  });
});
