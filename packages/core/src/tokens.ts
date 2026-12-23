/** Design tokens from the "call sheet" design system (docs/PLAN.md §12). */
export const colors = {
  paper: '#F5F3EF',
  surface: '#FFFFFF',
  ink: '#17132A',
  primary: '#6236E8',
  primary800: '#3F1DA0',
  primary100: '#E9E2FF',
  primary50: '#F4F0FF',
  primary300: '#B9A3FF',
  line: '#E3DFD8',
  chip: '#DAD5CC',
  /** Borders of fields, checkboxes, radios and switches: at least 3:1 on every background. */
  control: '#857F8F',
  segment: '#EAE6DF',
  muted: '#5E5A6B',
  coral: '#FF6B57',
  coral50: '#FFF0ED',
  /** Coral for text: 5.9:1 on white. */
  coral700: '#B3321F',
  darkPrimary: '#A98BFF',
} as const;

/** Placeholder portrait tones: [background, figure]. */
export const tones: ReadonlyArray<readonly [string, string]> = [
  ['#D8CEF5', '#B6A6EA'],
  ['#D9CFC4', '#BFAF9F'],
  ['#CFD8CC', '#AEBDA9'],
  ['#EBCFC8', '#D4ABA0'],
  ['#CBD0D8', '#A9B0BC'],
  ['#E5D3AE', '#CDB27E'],
];

export const fonts = {
  heading: 'BricolageGrotesque_700Bold',
  headingMedium: 'BricolageGrotesque_600SemiBold',
  body: 'InstrumentSans_400Regular',
  bodyMedium: 'InstrumentSans_500Medium',
  bodySemi: 'InstrumentSans_600SemiBold',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

export const minTouch = 44;
