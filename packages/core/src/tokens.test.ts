import { describe, expect, it } from 'vitest';
import { colors, minTouch } from './tokens';

/** Contrast of the colour pairs the apps use (WCAG 2.2 AA: 4.5 for text, 3 for controls). */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const c = colors;

describe('colour contrast', () => {
  const TEXT: Array<[string, string]> = [
    [c.ink, c.paper], [c.ink, c.surface], [c.ink, c.coral], [c.ink, c.primary100], [c.ink, c.segment],
    [c.muted, c.paper], [c.muted, c.surface], [c.muted, c.segment], [c.muted, c.primary50], [c.muted, c.coral50],
    ['#FFFFFF', c.primary], ['#FFFFFF', c.ink], [c.primary, c.paper], [c.primary, c.surface],
    [c.primary800, c.paper], [c.primary800, c.surface], [c.primary800, c.primary50], [c.primary800, c.primary100],
    [c.coral700, c.paper], [c.coral700, c.surface], [c.coral700, c.coral50],
  ];
  it.each(TEXT)('text %s on %s is readable', (fg, bg) => expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5));
  it.each([c.paper, c.surface, c.primary50])('field and checkbox borders show on %s', (bg) => expect(contrast(c.control, bg)).toBeGreaterThanOrEqual(3));
  it('keeps touch targets at 44', () => expect(minTouch).toBe(44));
});
