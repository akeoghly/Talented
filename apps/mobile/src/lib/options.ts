/** Choices offered at sign-up and when editing a profile. */
export const WORK = [
  ['acting', 'Acting'], ['modelling', 'Modelling'], ['voiceover', 'Voiceover'], ['hosting', 'Hosting'], ['extras', 'Extras'], ['kol', 'KOL'],
] as const;

export const LANGS = ['English', 'Mandarin', 'Malay', 'Tamil', 'Cantonese', 'Hokkien'];

export const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
