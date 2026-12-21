import { describe, expect, it } from 'vitest';
import { redactPath, scrubBreadcrumb, scrubEvent, scrubText } from './scrub';

describe('error report scrubbing (B11)', () => {
  it('removes personal data and secrets from text', () => {
    const s = scrubText('Code 482913 sent to daniel.lim@example.com, NRIC S1234567D, call 9123 4567 or +65 6123-4567, Bearer abc.def, eyJhbGciOi.eyJzdWIi.sig');
    expect(s).toBe('Code [code] sent to [email], NRIC [nric], call [phone] or [phone], [credential], [jwt]');
    expect(scrubText('token 3f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d')).toBe('token [token]');
    expect(scrubText('package hT3k_9QwErTy-uIoP2aSdF1 for rep_0123456789abcdef')).toBe('package [token] for rep_0123456789abcdef');
    expect(scrubText('from 203.0.113.7 and 2001:db8:85a3::8a2e:370:7334 at 04:37:57')).toBe('from [ip] and [ip] at 04:37:57');
    // Ordinary numbers and ids stay readable.
    expect(scrubText('casting c_telco has 2 roles, status 500, year 2026')).toBe('casting c_telco has 2 roles, status 500, year 2026');
  });

  it('removes secret path parts and query strings', () => {
    expect(redactPath('/public/packages/pk_tok_abc123?x=1')).toBe('/public/packages/:redacted');
    expect(redactPath('https://talented.sg/p/secret-token#top')).toBe('https://talented.sg/p/:redacted');
    expect(redactPath('https://talented.sg/not-me?t=sealed')).toBe('https://talented.sg/not-me');
  });

  it('strips request bodies, cookies, headers and user details from events', () => {
    const event = {
      message: 'Failed for amanda@example.com',
      user: { id: 'u_1', email: 'amanda@example.com', ip_address: '203.0.113.9', username: 'Amanda' },
      request: {
        url: 'https://api.talented.sg/public/packages/abcdef?token=1',
        method: 'POST',
        data: { email: 'amanda@example.com', code: '123456' },
        cookies: { talented_refresh: 'r' },
        query_string: 'token=1',
        headers: { authorization: 'Bearer x', cookie: 'a=b', 'user-agent': 'talented/1', 'x-talented-edge': 'secret', 'cf-connecting-ip': '1.2.3.4' },
      },
      extra: { body: 'Hello, my number is 91234567', nested: { password: 'p', note: 'call 81234567' } },
      exception: { values: [{ type: 'Error', value: 'User daniel@example.com not found', stacktrace: { frames: [{ filename: 'app.ts', lineno: 10 }] } }] },
    };
    const out = scrubEvent(event);
    expect(out.user).toEqual({ id: 'u_1' });
    expect(out.request).toEqual({ url: 'https://api.talented.sg/public/packages/:redacted', method: 'POST', headers: { 'user-agent': 'talented/1' } });
    expect(out.extra).toEqual({ nested: { note: 'call [phone]' } });
    expect(out.message).toBe('Failed for [email]');
    expect(out.exception.values[0]!.value).toBe('User [email] not found');
    expect(out.exception.values[0]!.stacktrace.frames[0]).toEqual({ filename: 'app.ts', lineno: 10 });
    expect(scrubEvent({ event_id: 'a'.repeat(32), contexts: { trace: { trace_id: 'b'.repeat(32) } } })).toEqual({ event_id: 'a'.repeat(32), contexts: { trace: { trace_id: 'b'.repeat(32) } } });
    expect(JSON.stringify(out)).not.toMatch(/amanda|daniel|123456|secret|203\.0\.113/);
  });

  it('drops console breadcrumbs and keeps only safe fetch details', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'token abc' })).toBeNull();
    const crumb = scrubBreadcrumb({ category: 'fetch', data: { method: 'POST', url: 'https://api.talented.sg/auth/verify?x=1', status_code: 400, request_body: '{"code":"123456"}' } });
    expect(crumb).toEqual({ category: 'fetch', data: { method: 'POST', url: 'https://api.talented.sg/auth/verify', status_code: 400 } });
  });
});
