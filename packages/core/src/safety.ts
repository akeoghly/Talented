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

export function screenMessage(body: string): ScreenResult {
  const reasons = new Set<string>();
  for (const { reason, re } of PATTERNS) if (re.test(body)) reasons.add(reason);
  return { hold: reasons.size > 0, reasons: [...reasons] };
}
