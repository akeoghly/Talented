import { NextResponse, type NextRequest } from 'next/server';

/**
 * Content Security Policy (SECURITY.md F15, §4.9).
 *
 * Scripts run only with this request's nonce (Next.js adds it to its own
 * scripts), so an injected <script> or inline handler doesn't run. Styles allow
 * 'unsafe-inline' because React style attributes can't carry a nonce; CSS can't
 * run code. No plugins, no framing, forms post only to this site.
 */
/** Where photo links point: R2 in production (MEDIA_ORIGIN), the API itself locally. */
const MEDIA_ORIGIN = new URL(process.env.MEDIA_ORIGIN ?? process.env.API_URL ?? 'http://localhost:4000').origin;

export function csp(nonce: string, dev = false) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${MEDIA_ORIGIN}`,
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const policy = csp(nonce, process.env.NODE_ENV === 'development');
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
