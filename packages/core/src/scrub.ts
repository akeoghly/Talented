/**
 * Scrubbing for error reports (B11, SECURITY.md F9). The API, the website and the
 * app all pass every Sentry event and breadcrumb through here before it is sent,
 * so names, emails, sign-in codes, tokens and message text never leave our side.
 *
 * Written without Sentry's types so each app can use its own Sentry SDK version.
 */

/** Paths whose last part is a secret: package links, sign-in links, admin links. */
const SECRET_PATHS: Array<[RegExp, string]> = [
  [/\/public\/packages\/[^/?#]+/g, '/public/packages/:redacted'],
  [/\/p\/[^/?#]+/g, '/p/:redacted'],
  [/\/media\/[^?#]+/g, '/media/:redacted'],
];

/** Removes secret path parts and the whole query string and fragment from a URL or path. */
export function redactPath(url: string): string {
  let out = url.split(/[?#]/)[0]!;
  for (const [re, to] of SECRET_PATHS) out = out.replace(re, to);
  return out;
}

const PATTERNS: Array<[RegExp, string]> = [
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[jwt]'],                      // JWTs
  [/\b(?:Bearer|Basic)\s+[\w.~+/=-]+/gi, '[credential]'],
  [/\b[STFGM]\d{7}[A-Z]\b/g, '[nric]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],                     // IPv4
  [/\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi, '[ip]'],          // IPv6                            // NRIC / FIN
  [/(?<![\w-])(?:\+?65[\s-]?)?[3689]\d{3}[\s-]?\d{4}(?![\w-])/g, '[phone]'], // Singapore numbers
  [/(?<![\w-])\d{6}(?![\w-])/g, '[code]'],                         // sign-in and authenticator codes
  [/\b[A-Za-z0-9_-]{32,}\b/g, '[token]'],                          // long random strings: tokens, keys
];

/** Replaces personal data and secrets inside free text. */
export function scrubText(text: string): string {
  // IPv6: hex groups with "::", or at least five groups (so clock times like 04:37:57 stay).
  let out = text.replace(/[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}/gi, (m) => (m.includes('::') || m.split(':').length >= 5) && /[0-9a-f]/i.test(m) ? '[ip]' : m);
  for (const [re, to] of PATTERNS) out = out.replace(re, to);
  // Shorter random tokens (package links are 24 characters) mix upper and lower case; our ids are lowercase.
  return out.replace(/(?<![\w-])[A-Za-z0-9_-]{20,}(?![\w-])/g, (m) => (/[A-Z]/.test(m) && /[a-z]/.test(m) && /\d/.test(m) ? '[token]' : m));
}

/** Keys whose values are dropped wherever they appear. */
const DROP = /^(authorization|cookies?|set-cookie|x-talented-edge|password|passcode|secret|token|access_?token|refresh_?token|code|otp|totp|email|display_?name|full_?name|date_?of_?birth|dob|body|data|query_string|ip_address|phone)$/i;
/** Headers worth keeping on a request. Everything else goes. */
const KEEP_HEADERS = new Set(['user-agent', 'content-type', 'content-length', 'accept', 'x-talented-client']);
const URL_KEYS = /^(url|from|to|href|referrer|referer|transaction)$/i;
/** Sentry's own ids and fields, which must reach it unchanged. */
const STRUCTURAL = /^(event_id|trace_id|span_id|parent_span_id|public_key|org_id|sample_rand|sampled|release|dist|environment|platform|level|timestamp|start_timestamp|type|mechanism)$/;

function walk(value: unknown, key: string, depth: number): unknown {
  if (depth > 12) return '[deep]';
  if (typeof value === 'string' && STRUCTURAL.test(key)) return value;
  if (typeof value === 'string') return URL_KEYS.test(key) ? scrubText(redactPath(value)) : scrubText(value);
  if (Array.isArray(value)) return value.map((v) => walk(v, key, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (DROP.test(k) || k === 'normalizedRequest' || k === 'ipAddress') continue;
      if (k === 'headers' && v && typeof v === 'object') {
        out[k] = Object.fromEntries(Object.entries(v).filter(([h]) => KEEP_HEADERS.has(h.toLowerCase())));
        continue;
      }
      out[k] = walk(v, k, depth + 1);
    }
    return out;
  }
  return value;
}


/**
 * Scrubs a Sentry event: request bodies, cookies, query strings and most headers
 * are dropped, URLs lose their secret parts, the user is reduced to an id, and all
 * remaining text is passed through scrubText. Stack frames keep file and line.
 */
export function scrubEvent<T extends object>(event: T): T {
  const id = (event as { user?: { id?: string | number } }).user?.id;
  const out = walk({ ...event, user: undefined }, '', 0) as Record<string, unknown>;
  if (id !== undefined) out.user = { id: String(id) };
  else delete out.user;
  return out as T;
}


/**
 * Scrubs a breadcrumb. Console messages are dropped (they can hold anything); for
 * fetch and navigation breadcrumbs only the method, redacted URL and status remain.
 */
export function scrubBreadcrumb<T extends object>(crumb: T): T | null {
  const { category, data } = crumb as { category?: string; data?: Record<string, unknown> };
  if (category === 'console') return null;
  const kept: Record<string, unknown> = {};
  if (data) {
    for (const k of ['method', 'status_code', 'url', 'from', 'to']) {
      const v = data[k];
      if (typeof v === 'string') kept[k] = scrubText(redactPath(v));
      else if (typeof v === 'number') kept[k] = v;
    }
  }
  const out = walk({ ...crumb, data: undefined }, '', 0) as Record<string, unknown>;
  if (data) out.data = kept;
  return out as T;
}

/**
 * Sentry's `dataCollection` option for the server SDKs (API and website): collect
 * nothing personal in the first place. scrubEvent then cleans whatever remains.
 * No source lines are sent either; stack frames keep their file and line.
 */
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: ['user-agent', 'content-type'] }, response: false },
  httpBodies: [] as never[],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 0,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
};

/**
 * Sentry integrations to turn off. ProcessSession sends "release health" sessions,
 * which skip beforeSend and carry the client's IP address and user id.
 */
export const SENTRY_DROPPED_INTEGRATIONS = ['ProcessSession'];
export const withoutDroppedIntegrations = <T extends { name: string }>(list: T[]) => list.filter((i) => !SENTRY_DROPPED_INTEGRATIONS.includes(i.name));
