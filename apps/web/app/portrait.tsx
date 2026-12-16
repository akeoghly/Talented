import { tones } from '@talented/core';

/** Tonal placeholder portrait, matching the app, until real photos are uploaded. */
export function Portrait({ tone, label }: { tone: number; label?: string }) {
  const [bg, fg] = tones[tone % tones.length]!;
  return (
    <svg viewBox="0 0 100 125" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} style={{ width: '100%', height: 'auto' }}>
      <rect width="100" height="125" fill={bg} />
      <circle cx="50" cy="52" r="19" fill={fg} />
      <path d="M10 125c2-27 19-42 40-42s38 15 40 42z" fill={fg} />
    </svg>
  );
}
