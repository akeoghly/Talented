import { describe, expect, it } from 'vitest';
import { base32Encode, openSecret, sealSecret, totpAt, verifyTotp } from './totp';

describe('TOTP (RFC 6238)', () => {
  // RFC 6238 appendix B, SHA-1 seed "12345678901234567890", truncated to 6 digits.
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('matches the RFC test vectors', () => {
    expect(totpAt(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(totpAt(secret, Math.floor(1234567890 / 30))).toBe('005924');
    expect(totpAt(secret, Math.floor(2000000000 / 30))).toBe('279037');
  });
  it('accepts one step of drift and refuses replays', () => {
    const now = 1_800_000_000_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(secret, totpAt(secret, step - 1), null, now)).toBe(step - 1);
    expect(verifyTotp(secret, totpAt(secret, step - 2), null, now)).toBeNull();
    expect(verifyTotp(secret, totpAt(secret, step), step, now)).toBeNull();
    expect(verifyTotp(secret, 'abcdef', null, now)).toBeNull();
  });
  it('seals secrets so they only open with the same pepper', () => {
    const pepper = new TextEncoder().encode('p'.repeat(40));
    const sealed = sealSecret(pepper, 'JBSWY3DPEHPK3PXP');
    expect(sealed).not.toContain('JBSWY3DPEHPK3PXP');
    expect(openSecret(pepper, sealed)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => openSecret(new TextEncoder().encode('q'.repeat(40)), sealed)).toThrow();
    // A tag cut short is refused, not checked on fewer bytes.
    const [v, iv, enc, tag] = sealed.split('.');
    const short = [v, iv, enc, Buffer.from(tag!, 'base64url').subarray(0, 4).toString('base64url')].join('.');
    expect(() => openSecret(pepper, short)).toThrow();
  });
});
