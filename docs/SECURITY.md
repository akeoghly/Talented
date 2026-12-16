# Talented: security and privacy plan

This is the security plan for Talented, from the current MVP to public launch and beyond. It covers:

- what we protect and from whom
- what is wrong in the code today
- the controls to build, area by area
- the security gates each phase must pass

The delivery schedule is in [ROADMAP.md](ROADMAP.md); every security task there points back to a section here.

**Standards we build to**
- **API and websites:** [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) Level 2, with the OWASP Top 10 as the minimum
- **Mobile apps:** [OWASP MASVS](https://mas.owasp.org/MASVS/) (L1 and the privacy controls)
- **Law:** the Singapore **PDPA**, plus Apple and Google store rules for apps with user content

---

## 1. What we protect, and from whom

### 1.1 Assets

| Asset | Why it matters |
|---|---|
| Talent profiles: name, photos, playing age, height, languages, region, date of birth | Personal data. Photos plus region can help someone find a person. |
| Messages, callback invites and callback addresses | Private conversations. The address reveals where someone will be, and when. |
| Applications and booking history | Commercially sensitive for agencies and companies. |
| Agency rosters, private notes and packages | An agency's core business asset. Competitors would like to copy it. |
| Organisation verification (the ✓ badge) | The trust promise. A fake verified agency is the main scam route. |
| Sessions and sign-in codes | Whoever holds them can act as that user. |
| Admin console and infrastructure credentials | Access to everyone's data. |
| Billing (later) | Money, and Stripe account access. |

### 1.2 Threats

| Threat actor | What they try | Main defences |
|---|---|---|
| **Scammers** posing as agencies or brands | Ask talent for "portfolio" fees or deposits, move them to WhatsApp, collect IDs | Verification before posting or messaging (§4.3); message screening, report and block (§4.6); suspensions |
| **Account takeover** | Guess sign-in codes, steal tokens, phish codes | Rate limits and HMAC codes (§4.1); short sessions with revocation (§4.1); phishing warnings in the code email |
| **Stalkers and harassers** | Find out where a person lives or will be | Region only, never an address; callback address only after the talent confirms; EXIF stripped from photos (§4.5); block |
| **Scrapers and competitors** | Bulk-copy talent profiles and rosters | Scout opt-in; per-user rate limits; no public profile listing; package links that expire and can be revoked |
| **Curious or malicious insiders** | Read messages, export data | Least-privilege admin roles, reasons required to view private data, audit log, no bulk export (§4.12) |
| **Malicious uploads** | Malware, illegal or explicit content, oversized files | Uploads go straight to private storage, are re-encoded, scanned and moderated (§4.5) |
| **Abuse of the system** | Email bombing through sign-in, spam castings, denial of service | Rate limits, WAF, posting limits for new organisations |
| **Supply-chain attacks** | A compromised npm package or GitHub Action | Lockfile, update review, Actions pinned to a commit SHA, allow-list for install scripts (§4.10) |

---

## 2. Current findings (review of commit `061fc4b`)

A review of the MVP code found the issues below. Severity is measured against a production deployment. Every Critical and High finding must be fixed in **Phase A** of the roadmap, before any server holds real people's data.

| ID | Severity | Finding | Where | Fix | Phase |
|---|---|---|---|---|---|
| F1 | **Critical** | **Unsafe defaults when `NODE_ENV` isn't `production`.** Demo sign-in is on, `/auth/code` returns the code in its response, and a built-in JWT secret is used. A staging or test server deployed without `NODE_ENV=production` would let anyone sign in as any email, or forge tokens. | `apps/api/src/config.ts` | Default to secure. Dev shortcuts only when `APP_ENV=local` **and** the server listens on localhost. Fail to start if `APP_ENV` is missing, if `JWT_SECRET` is missing outside local, or if dev login is set while `DATABASE_URL` is set. | A |
| F2 | **Critical** | **Production can silently run on an in-memory database.** Without `DATABASE_URL` and with no `PGLITE_DIR`, the API starts on in-memory PGlite and loses all data on restart. | `config.ts`, `db/index.ts` | Require `DATABASE_URL` outside local. Require TLS to Postgres (`sslmode=verify-full` with the RDS certificate bundle). | A |
| F3 | **High** | **No rate limiting anywhere.** Requesting a new code resets the attempt counter, so codes can be guessed indefinitely (5 tries per code, unlimited codes). `/auth/code` can also be used to email-bomb anyone. | `routes/auth.ts`, `app.ts` | Add rate limits backed by Redis (§4.1, §4.8). Cap codes per email and per IP. Count failed attempts per email across codes. | A |
| F4 | **High** | **Scout lists every freelance talent.** There is no opt-in, although the app says "who said they're open to representation". This breaks the PDPA purpose limitation and makes scraping easy. | `routes/agency.ts` `/agency/scout` | Add an `openToRepresentation` flag (default off) and a setting in the talent profile. Return only those who opted in. Limit results and rate-limit the endpoint. | A |
| F5 | **High** | **Sessions can't be revoked.** Tokens are 30-day JWTs with no server-side session, so signing out, suspending a user or deleting an account doesn't end their access. | `http.ts` | Short access tokens plus rotating refresh tokens held in a `sessions` table (§4.1). Check user status on every request. | A |
| F6 | **High** | **The mobile web app stores the token in `localStorage`**, where any script injection can read it. | `apps/mobile/src/lib/storage.ts` | Web keeps the access token in memory only, and the refresh token in an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/auth/refresh`. Add a strict CSP (§4.9). | B |
| F7 | Medium | **Sign-in codes are stored as unsalted SHA-256.** A 6-digit code can be reversed instantly if the table leaks. | `routes/auth.ts` | HMAC-SHA256 with a server-side secret (pepper) over `email + code`. | A |
| F8 | Medium | **CORS reflects any origin** (`origin: true`). This is harmless with bearer tokens, but dangerous once cookies are used. | `app.ts` | Allow only the web app and website origins for each environment. | A |
| F9 | Medium | **Package tokens show up in logs and Referer headers.** Fastify logs the full URL, including `/public/packages/:token`. | `server.ts`, web `/p/[token]` | Redact the token in the log serializer. Send `Referrer-Policy: no-referrer` on `/p/*`. Rate-limit token lookups. Add revoke and view logging. | A |
| F10 | Medium | **Self-tape links can be any URL.** Casting teams could be sent phishing or malware links. | `applySchema` | Short term: allow only YouTube, Vimeo and Google Drive links and show the domain. Phase C: in-app upload replaces links. | A |
| F11 | Medium | **UEN squatting.** Anyone can register a real company's UEN first; the real company then gets "already on Talented". | `routes/auth.ts` `/orgs` | Pending registrations don't reserve a UEN. Verification decides who owns it. Add a "this is my company" dispute path in admin. | B |
| F12 | Medium | **Message screening is a regex list only**, with no report, block or review queue. Store rules require report and block. | `packages/core/src/safety.ts`, messaging | Report, block and a moderation queue with release and deny (§4.6). | B |
| F13 | Medium | **No audit log** for admin, verification or other sensitive actions. | none yet | Append-only `audit_log` table (§4.11). | B |
| F14 | Medium | **No account deletion or data export.** Apple requires in-app account deletion, and the PDPA requires access and correction. | none yet | Deletion and export flows (§4.4). | B |
| F15 | Medium | **No security headers** on the website or the web app export. | `apps/web`, web export host | CSP, HSTS, frame-ancestors and related headers (§4.9). | B |
| F16 | Low | Date of birth is stored in plain text, though it's only needed to confirm 18+. | `users.date_of_birth` | Store `adultConfirmedAt` and the birth year; drop the full date, or encrypt it if legal advice says to keep it. | B |
| F17 | Low | When representation ends, the agency stays in existing threads. | `threads.ts` | Remove the former agency from open threads, and post a system message. | C |
| F18 | Low | Expo push tokens are never cleaned up when a device unregisters. | `services.ts` | Read push receipts and delete tokens marked `DeviceNotRegistered`. | B |
| F19 | Low | Android backup may include app data. | `app.json` | Set `android.allowBackup: false`. SecureStore keys use `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. | A |
| F20 | Info | Fastify logs IP addresses and URLs at info level. Retention isn't set. | `server.ts` | Log redaction and a set retention period (§4.11). | B |

What is already right, and must stay that way:
- No passwords; codes have a 10-minute life and a 5-attempt cap per code.
- IDs and package tokens are random (16 hex characters and 144 bits).
- Every route checks who the user is and what they may touch.
- Thread access is limited to participants.
- Held messages are hidden from recipients.
- Callback addresses are only revealed after confirmation.
- Package pages never show contact details and are marked `noindex`.
- Input is validated with zod everywhere.
- 500 errors are generic.
- The mobile app stores tokens in SecureStore.

---

## 3. Security gates

A phase isn't finished until its gate passes. The tech lead signs each gate; the founder signs Gates 3 and 4.

| Gate | When | Must be true |
|---|---|---|
| **G1: Safe to deploy** | End of Phase A | All Critical and High findings (F1–F5, F7–F10, F19) are fixed, with tests. CI runs SAST, a dependency audit and secret scanning. Branch protection is on. No real personal data has existed anywhere before this gate. |
| **G2: Safe for beta users** | End of Phase B | Production infrastructure matches §4.7. Sessions, deletion and export work. The audit log is live. Backups have been restored once. The privacy notice and terms are published. A DPO is appointed. The admin console is behind SSO with hardware-key MFA. All Medium findings are fixed or scheduled with a date. |
| **G3: Safe for the public** | Before store submission | An external penetration test (web, API, iOS, Android) is done, and all Critical and High results are fixed and retested. The incident-response tabletop exercise is done. The store privacy labels and Play Data Safety form match the PDPA notice. `security.txt` and the vulnerability disclosure page are live. A ZAP baseline scan is clean. |
| **G4: Project close** | End of stabilisation | No open High findings. Ninety days of monitoring with alerts reviewed. Key rotation has been done once. The second restore test has passed. The security runbook is handed over. |

---

## 4. Controls, area by area

### 4.1 Identity, sign-in and sessions

**Sign-in codes**
- Six digits from `crypto.randomInt`. Store `HMAC-SHA256(pepper, lower(email) + ":" + code)`. The pepper is kept in Secrets Manager and is separate from the JWT keys.
- Codes last 10 minutes, are single-use and allow 5 wrong tries. After that the code is dead and a new one is needed.
- **Limits (Redis):**
  - At most 3 code requests per email per 15 minutes, and 10 per day.
  - At most 20 code requests per IP per hour.
  - At most 20 failed verifications per email per 24 hours, after which the email is locked for 1 hour and the owner is told by email.
- The same response is returned whether or not the email exists (already true).
- The code email shows the code and the device and approximate location that asked for it. It says "Talented will never ask you for this code" and links to "This wasn't me", which ends all sessions.
- Turnstile or hCaptcha on the web sign-in form only after repeated requests from the same IP. Never on the native apps.

**Sessions**
- **Access token:** a JWT that lasts 15 minutes. It carries `sub`, `sid` (session id) and `kid` (key id), uses HS256 with keys rotated every 90 days, and `jwtVerify` keeps the algorithm allow-list.
- **Refresh token:** 256 random bits, stored only as a SHA-256 hash in `sessions` (`id, user_id, family_id, token_hash, device_label, created_at, last_used_at, ip_prefix, revoked_at`).
  - It rotates on every use, with a 30-day sliding life and 90 days at most.
  - If an old refresh token is reused, the whole session family is revoked and the user is told (this catches stolen tokens).
- **Every request** loads the session and the user's `status` (`active | suspended | deleted`). Suspended or deleted users are refused straight away. The cache lasts 60 seconds at most.
- **Where tokens live:**
  - **Native apps:** the refresh token in SecureStore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); the access token in memory.
  - **Mobile web app:** the refresh token in an `HttpOnly; Secure; SameSite=Strict; Path=/auth/refresh` cookie on the API domain; the access token in memory. Cookie-authenticated requests need a CSRF token, and are only accepted from the allow-listed origins.
- **Account → Devices** screen: lists sessions, lets the user sign one out, or "sign out everywhere".

**Organisation accounts**
- Members have a role in the organisation: `owner`, `admin` or `member`.
  - Only owners and admins invite people, edit rules for each talent, create packages and (later) manage billing.
  - Invites are single-use tokens that last 7 days, are bound to the invited email and are stored as hashes.
- A fresh sign-in (within 10 minutes) is needed to transfer ownership, change billing, or delete the organisation.
- **Passkeys** (WebAuthn) are offered to all users in the stabilisation phase. Organisation owners are strongly encouraged to use them; once 80% of owners have one, they become required.
- **Singpass/Myinfo** (after launch) confirms a talent's name and age without our collecting NRIC numbers.

**Sign in with Apple** is only required if we add third-party sign-in such as Google. Email codes alone don't trigger the rule. Re-check the guideline before submission.

### 4.2 Authorisation

- **One policy module** (`apps/api/src/policy.ts`) with `can(actor, action, resource)`. Routes call it; no ad-hoc checks. Deny by default.
- **Access matrix test:** a table-driven test that calls **every route** as anonymous, talent, the talent's own agency, another agency, the posting company, another company, a pending organisation and a suspended user. It asserts the expected status for each. CI fails if a route is missing from the table.
- Random IDs are never relied on for access. Every read checks ownership or participation.
- Responses are built from explicit types (Fastify response schemas), never from spread database rows, so new columns can't leak by accident.
- Pending, suspended and deleted organisations can't post, message, submit or send invites. Today some checks only look for `orgId`; the policy module must check the organisation's verification status everywhere.
- **Later (defence in depth):** Postgres row-level security on `messages`, `threads` and `applications`, using a per-request `app.user_id` setting.

### 4.3 Organisation verification

1. Sign-up collects the UEN, legal name and a work email domain. For agencies, it also collects the MOM employment agency licence number where they hold one.
2. A verifier checks:
   - the business is live in ACRA, using BizFile+ (manual at first, through the BizFile API once the volume justifies it)
   - the name matches
   - the email domain matches the company's website
   - the licence is in the MOM employment agency directory, where one is given
3. Each check, with its evidence, is recorded in `org_verifications` and the audit log. Two-person approval is required for organisations whose domain doesn't match.
4. **Disputes:** a second registration of the same UEN goes to review, not to "taken". The verified owner wins.
5. Organisations are re-verified every 12 months, and straight away when the name changes.
6. **Kill switch:** suspending an organisation ends every member's sessions, hides its castings and freezes its threads (talent still see the warning).
7. **Limits for new organisations** in their first 30 days: 3 open castings, and 50 new conversations a day.

### 4.4 Privacy and personal data (PDPA)

- **DPO:** appoint one before beta and publish their contact details (Phase B).
- **Notices and consent:**
  - The privacy notice is shown at sign-up. Each user's consent records the notice version and date.
  - Marketing email is opt-in and separate.
  - Do Not Call rules apply if we ever text or WhatsApp marketing.
- **Data minimisation:**
  - Date of birth is replaced with `adultConfirmedAt` plus the birth year (F16).
  - Region only; no home address is ever collected.
  - The callback address lives on the invite and is shown only to confirmed talent.
- **Visibility controls** for talent:
  - "Open to representation", which controls Scout (F4).
  - Photos visible to: verified organisations only (default) or nobody until I apply.
  - An optional watermark on portfolio images.
- **Access and export:** Account → "Download my data" builds a JSON plus media ZIP, available for 7 days through a signed link. It must be done within 30 days; aim for minutes.
- **Deletion** (in-app, required by Apple):
  1. Confirm with a fresh sign-in code.
  2. A 14-day grace period, during which signing in cancels the deletion.
  3. Then personal data is removed. Other people's records keep an anonymised "Former member". Media is deleted from storage and the CDN.
  4. Sessions end immediately.
- **Transfers abroad:** data is hosted in Singapore (AWS `ap-southeast-1`). Each processor outside Singapore is listed in the notice and covered by a data processing agreement: Expo push, Postmark, Sentry, Stripe and Vercel.
- **Retention:** see §5. Deletion jobs run daily.

### 4.5 Photos, video and self-tapes

- **Uploads:** the client asks the API for a **presigned S3 POST**. The bucket is private. Content type is restricted to JPEG, PNG, HEIC or MP4/MOV, with size limits of 15 MB for images and 300 MB for video, and a key the server chooses.
- **Processing pipeline:** S3 event → worker. The worker:
  1. Checks magic bytes.
  2. Scans for malware (GuardDuty Malware Protection for S3).
  3. **Re-encodes** images with `sharp` (this strips EXIF and GPS) and transcodes video with MediaConvert.
  4. Runs automated moderation (Rekognition moderation labels). Anything over the threshold goes to the moderation queue.
  5. Only then marks the file `ready`.
- **Serving:** through CloudFront with signed URLs that last 10 minutes or less. Nothing is public. Package pages use signed URLs too.
- **Limits:** 12 photos and 1 reel per profile; 3 self-tapes per application.

### 4.6 Messaging, trust and safety

- **Report** on every message, profile, casting and organisation. **Block** on every conversation; a blocked organisation can't contact that person again.
- **Moderation queue** in the admin console covers:
  - held messages (release or confirm)
  - reports
  - flagged media
  - organisation disputes

  Each has service levels: held messages within 4 working hours, reports within 24 hours.
- **Screening:** the rule list in `packages/core/src/safety.ts` stays (maintained by trust and safety, with test cases for every rule). Add:
  - link warnings ("You're leaving Talented")
  - a first-contact rate limit
  - a warning banner when someone asks to move to WhatsApp or Telegram
- **Repeat offenders:** two confirmed fee or deposit attempts automatically suspend the organisation, pending review.
- **No attachments in messages** until the media pipeline (§4.5) covers them.
- **Transparency:** senders see "held for review"; recipients see a safety note, never the content.

### 4.7 Infrastructure (AWS Singapore)

- **Accounts:** AWS Organizations with `security`, `staging` and `prod` accounts. Single sign-on (IAM Identity Center) with hardware-key MFA. No IAM users and no long-lived access keys.
- **Infrastructure as code:** Terraform for everything, with plans reviewed in pull requests and applies run from CI.
- **Network:**
  - A VPC with private subnets for compute, the database and Redis.
  - Public access only through an ALB, with AWS WAF managed rules and rate rules.
  - No SSH; admin access through SSM Session Manager.
- **Compute:** the API on ECS Fargate, with at least 2 tasks across availability zones. Each task has a least-privilege role, a read-only root filesystem and a non-root user.
- **Database:**
  - RDS Postgres 17, encrypted with KMS, Multi-AZ in production.
  - `rds.force_ssl=1`, no public access.
  - 14-day point-in-time recovery, and a daily snapshot copied to the `security` account through AWS Backup.
- **Cache:** ElastiCache Redis, used for rate limits, with in-transit encryption and an auth token.
- **Storage:** S3 with Block Public Access, SSE-KMS and versioning on media; served through CloudFront with OAC.
- **Detection:** CloudTrail across all accounts, GuardDuty, Security Hub (AWS Foundational Best Practices) and AWS Config. Findings go to the security channel.
- **Website:** on Vercel, Singapore region. It only reads public endpoints and has no secrets beyond `API_URL`. If Vercel is ever a concern, it moves to CloudFront plus Lambda.

### 4.8 API hardening

- `@fastify/helmet`, a CORS allow-list (F8), `bodyLimit` of 100 KB (uploads go directly to S3), and request timeouts.
- **Rate limits** (`@fastify/rate-limit` with Redis):
  - 300 requests per minute per user overall
  - stricter limits on auth (§4.1), Scout, package views, posting, messaging and invites
- **Pagination** on every list, with a maximum page size of 50.
- **Fixed outbound hosts.** Only these are allowed:
  - Expo push
  - Postmark
  - Stripe
  - BizFile (later)

  User-supplied URLs are never fetched (no SSRF).
- **Webhooks** (Stripe, Postmark) have their signatures checked, events are processed idempotently using the event id, and replays are rejected.
- **Errors:** generic messages for 500s (already done), a request id in every response, no stack traces.
- **Migrations:** they must stay compatible with the previous release (expand then contract) and are reviewed by a second engineer.

### 4.9 Website and mobile web app

- **Headers on every response:**
  - `Content-Security-Policy` with nonces through Next middleware. Its policy is `default-src 'self'`, `img-src` limited to our CDN, `connect-src` limited to the API, and `frame-ancestors 'none'`.
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`, and `no-referrer` on `/p/*`
  - `Permissions-Policy` turning off the camera, microphone and location on the website
- The mobile web export is served with the same headers. Token handling follows §4.1.
- **Package links:** they last at most 30 days, can be revoked, record each view (time and approximate location), and are rate-limited for each token. The page is `noindex` (already done).
- `/.well-known/security.txt`, and Apple and Android verified-link files so the native apps open their own links (App Links and Universal Links). This avoids custom-scheme hijacking.

### 4.10 Mobile apps

- **No secrets in the app bundle.** Every `EXPO_PUBLIC_*` value is treated as public.
- **Updates:** EAS Build for store binaries. EAS Update over-the-air updates are **code-signed**, so an update that isn't signed is rejected.
- **Deep links:** verified links only (§4.9). Route parameters are checked with zod before use.
- **Push notifications** never contain addresses, fees or message text from held messages. The lock-screen preview is limited to "New message from Northbay Films".
- **Android:** `allowBackup: false` (F19), no clear-text traffic. **iOS:** App Transport Security stays at its default (no exceptions).
- **Before each release:** MobSF static scan of both binaries, and the MASVS checklist reviewed.
- **Later:** App Attest and Play Integrity on sign-in, if abuse appears.
- **Certificate pinning is not planned.** It adds outage risk with little gain over TLS plus HSTS. Revisit after the pen test.

### 4.11 Logging, monitoring and audit

- **Pino redaction:** `req.headers.authorization`, `req.headers.cookie`, `body.code`, `body.token`, and any `/public/packages/:token` or invite token in URLs (rewritten to `:redacted`). Email addresses are only logged as an HMAC hash.
- **Sentry** for the API, web and apps, with `beforeSend` scrubbing using the same rules. Session replay stays off.
- **Alerts** (CloudWatch → PagerDuty or Opsgenie → on-call phone):
  - 5xx rate above 1%
  - p95 latency above 1 second
  - sign-in code requests above 3× the baseline
  - failed verifications above 3× the baseline
  - held messages above 3× the baseline
  - any GuardDuty High finding
  - backup failure
- **`audit_log` table:** `id, at, actor_id, actor_role, action, target_type, target_id, reason, ip_prefix, metadata`.
  - The application role may only `INSERT` and `SELECT` (no `UPDATE` or `DELETE` grants).
  - It covers every admin action, verification decision, suspension, role change, data export, deletion and package creation or revocation.
- **Retention:** application logs 30 days; security and audit logs 1 year (audit 2 years); CloudTrail 1 year.

### 4.12 Admin console

- A separate app at `admin.` that isn't linked from anywhere public. It uses SSO through the company's Google Workspace with **hardware security keys required**. Access is limited to the company network or a device-checking proxy such as Cloudflare Access.
- **Roles:** `verifier`, `moderator`, `support`, `admin`. Each sees only what their work needs.
- **Viewing a private conversation** needs a reason (for example a report id) and is logged. There is no bulk export from the console.
- Staff leaving: access is removed the same day, and the keys they could reach are rotated.

### 4.13 Secrets

- AWS Secrets Manager for each environment. The website and EAS hold only what they need.
- **Rotation:**
  - Database credentials every 90 days (automatic)
  - JWT keys every 90 days with `kid` overlap
  - The sign-in pepper only on compromise (rotating it invalidates live codes, which is acceptable)
  - Postmark and Stripe keys when staff leave
- **Leak prevention:** GitHub secret scanning with push protection, and gitleaks in CI and as a pre-commit hook.

### 4.14 Source code, CI and supply chain

- **Branch protection on `main`:**
  - a pull request with at least 1 review
  - required checks pass
  - no force-push
  - CODEOWNERS for `apps/api/src/policy.ts`, `routes/auth.ts`, `db/schema.ts`, `infra/` and `safety.ts`, which need tech-lead review
- **CI** (GitHub Actions; every third-party action pinned to a commit SHA):
  - lint, typecheck
  - unit and integration tests against a real Postgres service container
  - the access matrix test
  - a migration check
  - CodeQL and Semgrep
  - `pnpm audit --audit-level=high`
  - gitleaks
  - a CycloneDX SBOM for each release
- **Dependencies:** Renovate weekly, grouped. Every new dependency is checked for maintenance, licence and install scripts. `pnpm.onlyBuiltDependencies` stays an allow-list (already done).
- **Deploys:** GitHub OIDC to AWS (no stored keys). Staging deploys automatically; production deploys need a manual approval.
- **DAST:** an OWASP ZAP baseline scan against staging, nightly.

### 4.15 Payments (Phase E)

- Stripe Checkout, Billing and the Customer Portal (hosted pages), so card data never reaches our servers (PCI DSS SAQ A).
- Stripe webhooks follow §4.8. Plan limits are enforced on the server.
- The apps show plan status only, with no purchase links (store rules; see PLAN §9.5).
- The Stripe account uses hardware-key MFA for every user, and restricted API keys per service.

### 4.16 Backups and disaster recovery

- **Targets:** data loss of 5 minutes at most (RPO, from point-in-time recovery), and service back within 4 hours (RTO).
- **Restore test:** before beta, then every quarter. Restore the production snapshot into an isolated account, run the smoke tests, record how long it took, then destroy it.
- **Runbooks:**
  - database restore
  - region outage (re-deploy from Terraform in another region, from the cross-account snapshot)
  - leaked secret
  - lost domain or DNS
  - an Expo or Postmark outage

### 4.17 Incident response and breach notification

- **Severity levels:**
  - **SEV1:** personal data exposed, or the service down
  - **SEV2:** a security control failing, but no known exposure
  - **SEV3:** suspicious activity
- **On-call:** a weekly rota covering the tech lead and both back-end engineers; the founder is the escalation point.
- **Response steps:**
  1. **Contain:** revoke sessions or keys, suspend accounts, block IPs.
  2. **Preserve evidence:** snapshots and logs.
  3. **Assess.**
  4. **Notify.**
  5. **Recover.**
  6. **Post-mortem within 5 working days.**
- **PDPA data breach rules (confirm with the lawyer):**
  - Assess a suspected breach as soon as possible, within **30 days** of becoming aware.
  - If it's notifiable (likely significant harm, or **500 or more people**), tell the **PDPC within 3 calendar days** of deciding that.
  - Tell the affected people as soon as practicable when significant harm is likely.
  - Templates for both are kept in the runbook.
- **Tabletop exercise** before public launch (Gate 3). Scenario: a scam agency gets verified and messages 200 talent.

### 4.18 Vulnerability disclosure and testing

- `security@` mailbox, `security.txt`, and a disclosure page with safe harbour. Reports are acknowledged within 2 working days.
- **External penetration test** before public launch, covering the API, web, admin, iOS and Android. It's scoped from this document, findings are retested after fixes, and it's repeated every year and after major changes.
- **Bug bounty:** consider a private programme 6 months after launch.

---

## 5. Data inventory and retention

| Data | Stored in | Who can see it | Kept for | Deleted by |
|---|---|---|---|---|
| Email, name | `users` | The user; organisations they deal with (name only) | Until account deletion | Deletion job |
| Adult confirmation, birth year | `users` | Nobody (used for checks only) | Until account deletion | Deletion job |
| Talent profile (age range, height, languages, region) | `talent_profiles` | Verified organisations; Scout only with opt-in | Until account deletion | Deletion job |
| Photos, reels, self-tapes | S3 media bucket | Verified organisations through signed URLs | Until removed or the account is deleted; self-tapes 12 months after the casting closes | Lifecycle rule plus deletion job |
| Applications and history | `applications` | Talent, the posting organisation, the linked agency | 24 months after the casting closes, then anonymised | Nightly job |
| Messages and invites | `messages` | Thread participants | 24 months after the last message, then deleted | Nightly job |
| Held and reported content | `messages`, `reports` | Moderators | 24 months after a decision | Nightly job |
| Sign-in codes | `sign_in_codes` | Nobody | 10 minutes | Expiry check plus hourly purge |
| Sessions | `sessions` | The user (device list) | 90 days after last use | Nightly job |
| Packages | `packages` | The agency; the client through the link | 30 days after expiry | Nightly job |
| Push tokens | `push_tokens` | Nobody | Until the device unregisters or signs out | Push receipts plus sign-out |
| Notifications | `notifications` | The user | 90 days | Nightly job |
| Organisation verification evidence | `org_verifications`, private S3 | Verifiers | The organisation's life plus 2 years | Manual review |
| Audit log | `audit_log` | Admins | 2 years | Partition drop |
| Application logs | CloudWatch | Engineers | 30 days | Log group retention |
| Billing records (later) | Stripe; `subscriptions` | Organisation owners and admins | As tax law requires (confirm, likely 5 years) | Manual |

The retention periods are proposals. Confirm them with the lawyer during Phase B and put them in the privacy notice.
