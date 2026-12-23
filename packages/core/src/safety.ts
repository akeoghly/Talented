/**
 * Message screening. Talent scams usually ask for money up front ("portfolio
 * shoot", "registration fee", deposits) or try to move payment off the platform.
 * Matching messages are held for review instead of being delivered.
 */
const PATTERNS: Array<{ reason: string; re: RegExp }> = [
  { reason: 'Asks talent to pay a fee', re: /\b(registration|admin|processing|joining|listing|audition|casting|training|portfolio)\s+(fee|fees|charge|payment)\b/i },
  { reason: 'Asks talent to pay a fee', re: /\bpay\s+(a|the|us|me)?\s*(fee|deposit)\b/i },
  { reason: 'Asks for a deposit', re: /\b(deposit|down\s*payment|refundable\s+fee)\b/i },
  { reason: 'Paid portfolio shoot', re: /\bportfolio\s+shoot\b.*\b(pay|cost|S?\$\s?\d)/i },
  { reason: 'Moves payment off the platform', re: /\b(paynow|pay\s*lah|bank\s+transfer|transfer\s+(the\s+)?(money|payment|fee))\b.*\b(me|us|first|before)\b/i },
];

export interface ScreenResult {
  hold: boolean;
  reasons: string[];
}

/** Undoes the usual ways of hiding a word from a filter: look-alike letters, invisible characters, odd spacing. */
function plain(text: string) {
  return text.normalize('NFKC').replace(/[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, '').replace(/\s+/g, ' ');
}

export function screenMessage(input: string): ScreenResult {
  const body = plain(input);
  const reasons = new Set<string>();
  for (const { reason, re } of PATTERNS) if (re.test(body)) reasons.add(reason);
  return { hold: reasons.size > 0, reasons: [...reasons] };
}

/**
 * Contact details in a public profile text (bio). Profiles are seen by
 * organisations; contact goes through talented's messaging, where screening and
 * blocking work, so a bio can't carry a phone number, email, handle or link.
 */
export function contactDetailsIn(text: string): string | null {
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) return 'an email address';
  if (/(\+?65[\s-]?)?\b[689]\d{3}[\s-]?\d{4}\b/.test(text)) return 'a phone number';
  if (/\b(https?:\/\/|www\.)|\b[a-z0-9-]+\.(com|sg|net|org|io|me|co)\b/i.test(text)) return 'a link';
  if (/(^|\s)@[a-z0-9_.]{2,}/i.test(text) || /\b(whatsapp|telegram|insta(gram)?|tiktok|wechat|line id)\b/i.test(text)) return 'a social or messaging handle';
  return null;
}
