import { colors, fonts, tones } from '@talented/core';

export { colors, fonts, tones };

export const type = {
  display: { fontFamily: fonts.heading, fontSize: 32, lineHeight: 36, color: colors.ink, letterSpacing: -0.5 },
  h1: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 32, color: colors.ink, letterSpacing: -0.4 },
  h2: { fontFamily: fonts.heading, fontSize: 21, lineHeight: 26, color: colors.ink, letterSpacing: -0.2 },
  h3: { fontFamily: fonts.headingMedium, fontSize: 17, lineHeight: 22, color: colors.ink },
  fee: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 26, color: colors.ink, fontVariant: ['tabular-nums' as const] },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
  bodyMedium: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 21, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.bodySemi, fontSize: 11, lineHeight: 14, letterSpacing: 0.6, color: colors.muted, textTransform: 'uppercase' as const },
  value: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19, color: colors.ink, fontVariant: ['tabular-nums' as const] },
} as const;
