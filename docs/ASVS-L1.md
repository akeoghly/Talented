# OWASP ASVS 5.0 Level 1 self-assessment (ROADMAP C1)

Checked on 23 Dec 2026 against all **70 Level 1 requirements** of [ASVS 5.0.0](https://github.com/OWASP/ASVS), by reading the code and running the tests and scans named below. This is a self-assessment by the same hands that wrote the code, not an independent audit.

| Result | Count |
|---|---|
| Met | 52 |
| Met in part, accepted (explained below) | 2 |
| Doesn't apply | 16 |
| Not met | 0 |

"On servers" items (TLS, HSTS, certificates) are set in code and checked locally or by Terraform tests. They still need one look on real staging.

## Met in part

- **14.2.1, no sensitive data in URLs.** Client package links (`/p/…`) and the "This wasn't me" link in emails carry a random token in the address, because they must open with one click and without an account. To limit the risk, they expire (30 and 7 days at most), package links can be turned off, tokens are left out of our logs, and the pages send `no-referrer` and `noindex`. Sessions and sign-in codes are never in a URL.
- **15.2.1, components within the update time frames.** No Critical or High advisories. Three Moderate ones are open, in `minimatch` and `esbuild`. Both are used only while developing and building, never on a server or in the apps, and are inside their time frame (90 days, SECURITY §4.14).

## Encoding, injection and input (V1, V2)

| Requirement | Result | Evidence |
|---|---|---|
| 1.2.1, 1.2.3, 3.2.2 Output encoding | Met | React and React Native escape text; no `dangerouslySetInnerHTML` anywhere |
| 1.2.2 Safe URLs | Met | Self-tape links: only YouTube, Vimeo and Google Drive over HTTPS (`schemas.ts`) |
| 1.2.4 SQL injection | Met | Drizzle and bound parameters; Semgrep and ZAP found nothing |
| 1.2.5 Command injection | Met | The API never runs system commands |
| 1.3.1 HTML sanitising, 1.5.1 XML | Doesn't apply | No HTML input and no XML parsing |
| 1.3.2 No `eval` | Met | Refused by ESLint |
| 2.1.1 Validation rules written down | Met | `packages/core/src/schemas.ts` |
| 2.2.1, 2.2.2 Validation on the server | Met | Every body and parameter goes through zod in the API; 6,110 fuzzed requests gave no 500s |
| 2.3.1 Steps in order | Met | Status changes checked on the server (`app.test.ts`, `access.test.ts`) |

## Browser and web (V3, V4)

| Requirement | Result | Evidence |
|---|---|---|
| 3.2.1 Right content type and context | Met | `nosniff`, CSP, API answers only JSON and re-encoded JPEGs |
| 3.3.1 Secure cookies | Met | `__Secure-` prefix, `HttpOnly`, `SameSite=Strict` (fixed in Phase C, F39) |
| 3.4.1 HSTS | Met | 2 years on the API, website and web app |
| 3.4.2 CORS | Met | Fixed list of origins |
| 3.5.1, 3.5.2 Cross-site requests | Met | Bearer tokens; the cookie routes check the origin |
| 3.5.3 Safe methods don't change data | Met | Changes only through POST, PUT, PATCH and DELETE |
| 4.1.1 Content-Type with charset | Met | ZAP |
| 4.4.1 WebSockets | Doesn't apply | None |

## Files (V5)

| Requirement | Result | Evidence |
|---|---|---|
| 5.2.1 Size limits | Met | 12 MB and 50 megapixels; one photo decoded at a time |
| 5.2.2 Content checked | Met | The decoder decides the type; every image is re-encoded |
| 5.3.1 Never executed | Met | Private bucket, served through signed links |
| 5.3.2 Safe paths | Met | Keys chosen by the server |

## Sign-in and sessions (V6, V7)

| Requirement | Result | Evidence |
|---|---|---|
| 6.1.1 Limits written down | Met | SECURITY §4.1 |
| 6.2.1–6.2.8 Passwords (8 items) | Doesn't apply | talented has no passwords |
| 6.3.1 Brute-force limits work | Met | `security.test.ts` P2 and P3, also with requests sent at the same moment |
| 6.3.2 No default accounts | Met | Demo sign-in works only on localhost (`config.test.ts`) |
| 6.4.1 Codes random and short-lived | Met | `crypto.randomInt`, 10 minutes, single use |
| 6.4.2 No secret questions | Met | None |
| 7.2.1–7.2.4 Session tokens | Met | 256 random bits, checked on the server, new at each sign-in |
| 7.4.1, 7.4.2 Sessions end | Met | At sign-out, suspension and deletion; status checked on each request |

## Access and tokens (V8, V9, V10)

| Requirement | Result | Evidence |
|---|---|---|
| 8.1.1 Rules written down | Met | `policy.ts` and the access matrix in `access.test.ts` |
| 8.2.1, 8.2.2 Rules enforced | Met | The matrix calls every route as each kind of user; CI fails if a route is missing |
| 8.3.1 On the server | Met | The apps only hide buttons; the API decides |
| 9.1.1–9.1.3, 9.2.1 Tokens | Met | HS256 only, our own keys by `kid`, expiry enforced |
| 10.4.1–10.4.5 OAuth server (5 items) | Doesn't apply | None. Refresh tokens rotate and detect reuse anyway |

## Cryptography, network, set-up and data (V11–V15)

| Requirement | Result | Evidence |
|---|---|---|
| 11.3.1, 11.3.2, 11.4.1 Approved algorithms | Met | AES-256-GCM, SHA-256, HMAC-SHA-256. (TOTP uses HMAC-SHA-1, as its standard sets out) |
| 12.1.1, 12.2.1, 12.2.2 TLS | Met | TLS 1.2 minimum, always HTTPS, public certificates (`infra/edge.tf`) |
| 13.4.1 No source control data deployed | Met | `.dockerignore` |
| 14.2.1 Nothing sensitive in URLs | In part | See above |
| 14.3.1 Data cleared at sign-out | Met | Memory, tokens and cookies cleared. Photos may stay in the phone's image cache, in the app's private storage, until the system removes them |
| 15.1.1 Update time frames | Met | SECURITY §4.14 |
| 15.2.1 Components within them | In part | See above |
| 15.3.1 Only the needed fields | Met | Response schemas on every route |

## Next

Level 2 is the target in SECURITY.md. Assess against it together with the first independent penetration test.
