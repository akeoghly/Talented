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

/**
 * With EDGE_SECRET set, only requests that came through Cloudflare are answered, as in
 * the API. Otherwise anyone could call the Cloud Run origin directly and skip whatever
 * guards the admin host, or make up the address that rate limits count against.
 */
function cameThroughEdge(got: string | null, want: string): boolean {
  if (!got || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i += 1) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

export function proxy(request: NextRequest) {
  const edge = process.env.EDGE_SECRET;
  if (edge && !cameThroughEdge(request.headers.get('x-talented-edge'), edge)) return new NextResponse('Forbidden', { status: 403 });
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
      // No exceptions by request header: a header is the visitor's to set, and it would skip the checks above.
      source: '/((?!_next/static|favicon.ico).*)',
    },
  ],
};
