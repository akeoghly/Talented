# talented: security and privacy plan

talented is a product of **Maak** (UK) for Singapore, at talented.sg. This is its security plan, from the current MVP to public launch and beyond. It covers:

- what we protect and from whom
- what is wrong in the code today
- the controls to build, area by area
- the security gates each phase must pass

The delivery schedule is in [ROADMAP.md](ROADMAP.md); every security task there points back to a section here.

**Standards we build to**
- **API and websites:** [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) Level 2, with the OWASP Top 10 as the minimum
- **Mobile apps:** [OWASP MASVS](https://mas.owasp.org/MASVS/) (L1 and the privacy controls)
- **Law:** Singapore's **PDPA**, and **UK GDPR** because Maak is a UK company (confirm both apply when budget allows legal advice), plus Apple and Google store rules for apps with user content

**How it's run.** You (Maak's owner) are the Data Protection Officer, verifier and moderator. Claude does the engineering, drafting and testing in sessions, and can't act outside them. Hosting is on free tiers in Singapore (ROADMAP "Recommended stack"). Where a paid control isn't affordable yet, this plan uses a free equivalent and says what risk is left.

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

## 2. Findings (review of commit `061fc4b`; Phase A status in [G1.md](G1.md))

A review of the MVP code found the issues below. Severity is measured against a production deployment. Every Critical and High finding must be fixed in **Phase A** of the roadmap, before any server holds real people's data.

| ID | Severity | Finding | Where | Fix | Phase |
|---|---|---|---|---|---|
| F1 | **Critical** | **Unsafe defaults when `NODE_ENV` isn't `production`.** Demo sign-in is on, `/auth/code` returns the code in its response, and a built-in JWT secret is used. A staging or test server deployed without `NODE_ENV=production` would let anyone sign in as any email, or forge tokens. | `apps/api/src/config.ts` | Default to secure. Dev shortcuts only when `APP_ENV=local` **and** the server listens on localhost. Fail to start if `APP_ENV` is missing, if `JWT_SECRET` is missing outside local, or if dev login is set while `DATABASE_URL` is set. | **Fixed** (A, see G1.md) |
| F2 | **Critical** | **Production can silently run on an in-memory database.** Without `DATABASE_URL` and with no `PGLITE_DIR`, the API starts on in-memory PGlite and loses all data on restart. | `config.ts`, `db/index.ts` | Require `DATABASE_URL` outside local. Require TLS to Postgres (`sslmode=verify-full` with the RDS certificate bundle). | **Fixed** (A, see G1.md) |
| F3 | **High** | **No rate limiting anywhere.** Requesting a new code resets the attempt counter, so codes can be guessed indefinitely (5 tries per code, unlimited codes). `/auth/code` can also be used to email-bomb anyone. | `routes/auth.ts`, `app.ts` | Add rate limits stored in Postgres (§4.1, §4.8). Cap codes per email and per IP. Count failed attempts per email across codes. | **Fixed** (A, see G1.md) |
| F4 | **High** | **Scout lists every freelance talent.** There is no opt-in, although the app says "who said they're open to representation". This breaks the PDPA purpose limitation and makes scraping easy. | `routes/agency.ts` `/agency/scout` | Add an `openToRepresentation` flag (default off) and a setting in the talent profile. Return only those who opted in. Limit results and rate-limit the endpoint. | **Fixed** (A, see G1.md) |
| F5 | **High** | **Sessions can't be revoked.** Tokens are 30-day JWTs with no server-side session, so signing out, suspending a user or deleting an account doesn't end their access. | `http.ts` | Short access tokens plus rotating refresh tokens held in a `sessions` table (§4.1). Check user status on every request. | **Fixed** (A, see G1.md) |
| F6 | **High** | **The mobile web app stores the token in `localStorage`**, where any script injection can read it. | `apps/mobile/src/lib/storage.ts` | Web keeps the access token in memory only, and the refresh token in an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/auth/refresh`. Add a strict CSP (§4.9). | **Fixed** (B5) |
| F7 | Medium | **Sign-in codes are stored as unsalted SHA-256.** A 6-digit code can be reversed instantly if the table leaks. | `routes/auth.ts` | HMAC-SHA256 with a server-side secret (pepper) over `email + code`. | **Fixed** (A, see G1.md) |
| F8 | Medium | **CORS reflects any origin** (`origin: true`). This is harmless with bearer tokens, but dangerous once cookies are used. | `app.ts` | Allow only the web app and website origins for each environment. | **Fixed** (A, see G1.md) |
| F9 | Medium | **Package tokens show up in logs and Referer headers.** Fastify logs the full URL, including `/public/packages/:token`. | `server.ts`, web `/p/[token]` | Redact the token in the log serializer. Send `Referrer-Policy: no-referrer` on `/p/*`. Rate-limit token lookups. Add revoke and view logging. | **Fixed** (A, see G1.md) |
| F10 | Medium | **Self-tape links can be any URL.** Casting teams could be sent phishing or malware links. | `applySchema` | Short term: allow only YouTube, Vimeo and Google Drive links and show the domain. After launch: in-app video upload replaces links. | **Fixed** (A, see G1.md) |
| F11 | Medium | **UEN squatting.** Anyone can register a real company's UEN first; the real company then gets "already on Talented". | `routes/auth.ts` `/orgs` | Pending registrations don't reserve a UEN. Verification decides who owns it. Add a "this is my company" dispute path in admin. | **Fixed** (B5/B7: only a verified organisation holds a UEN; the admin page flags competing claims) |
| F12 | Medium | **Message screening is a regex list only**, with no report, block or review queue. Store rules require report and block. | `packages/core/src/safety.ts`, messaging | Report, block and a moderation queue with release and deny (§4.6). | **Fixed** (B8) |
| F13 | Medium | **No audit log** for admin, verification or other sensitive actions. | none yet | Append-only `audit_log` table (§4.11). | **Fixed** (B8, B7) |
| F14 | Medium | **No account deletion or data export.** Apple requires in-app account deletion, and the PDPA requires access and correction. | none yet | Deletion and export flows (§4.4). | **Fixed** (B9) |
| F15 | Medium | **No security headers** on the website or the web app export. | `apps/web`, web export host | CSP, HSTS, frame-ancestors and related headers (§4.9). | **Fixed** (B5) |
| F16 | Low | Date of birth is stored in plain text, though it's only needed to confirm 18+. | `users.date_of_birth` | Store `adultConfirmedAt` and the birth year; drop the full date, or encrypt it if legal advice says to keep it. | **Fixed** (B9) |
| F17 | Low | When representation ends, the agency stays in existing threads. | `threads.ts` | Remove the former agency from open threads, and post a system message. | After launch |
| F18 | Low | Expo push tokens are never cleaned up when a device unregisters. | `services.ts` | Read push receipts and delete tokens marked `DeviceNotRegistered`. | **Fixed** (B9) |
| F19 | Low | Android backup may include app data. | `app.json` | Set `android.allowBackup: false`. SecureStore keys use `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. | **Fixed** (A, see G1.md) |
| F20 | Info | Fastify logs IP addresses and URLs at info level. Retention isn't set. | `server.ts` | Log redaction and a set retention period (§4.11). | **Fixed** (A, B1) |

### Phase C review (23 Dec 2026)

A full review of the code, plus dynamic scans, a load test and a walk through the incident scenario. P numbers are the tests in `apps/api/src/security.test.ts`. **No Critical or High findings are open.**

| ID | Severity | Finding | Fix | Status |
|---|---|---|---|---|
| F21 | High | **Sign-in tries could be bypassed by sending them at the same moment**, for users and admins. | Tries counted before comparing, in one statement (P2) | Fixed |
| F22 | Medium | Failed queries put their values (emails, message text) in logs and Sentry. | Values removed from errors (P1) | Fixed |
| F23 | Medium | Rate limits could be dodged with many IPv6 addresses, and all website visitors shared one. | IPv6 counted by /64; the website proves itself with `WEB_SECRET` and passes the visitor on (P3) | Fixed |
| F24 | Medium | Large requests were read before sign-in was checked; several photos at once could use up the memory. | 100 KB limit except on the photo route; one photo decoded at a time (P4) | Fixed |
| F25 | Medium | Requests for money were screened in messages only, not in castings or callback invites. | Same screening everywhere (P5) | Fixed |
| F26 | Medium | Notifications quoted messages on the lock screen. | They name the sender only (P6) | Fixed |
| F27 | Medium | An agency kept seeing a talent's calendar and profile after representation ended. | Access ends with it (P7). Old threads: F17 | Fixed |
| F28 | Medium | Client packages couldn't be turned off and kept showing people who had left. | Turn off, view count, 30 days at most, people removed (P8) | Fixed |
| F29 | Medium | Castings of suspended or rejected organisations stayed visible. | Hidden and closed (P9) | Fixed |
| F30 | Low | Talent could see the casting team's notes in their application history. | Stages and times only (P10) | Fixed |
| F31 | Low | The admin sign-in showed whether an email belonged to an admin. | Same answer for everyone (P11) | Fixed |
| F32 | Medium | Limits for new organisations and automatic suspension weren't built. | 3 open castings in the first 30 days; two denied fee messages suspend (P12) | Fixed |
| F33 | Low | ACRA checks could stay unfinished, and castings stayed open after an organisation's last member left. | Nightly job finishes both (P13) | Fixed |
| F34 | Low | Names and places could hold phone numbers or links. | Refused (P14) | Fixed |
| F35 | Low | Push tokens weren't checked, and broken text gave a 500. | Checked; answered with 400 (P1, P16) | Fixed |
| F36 | Low | Android asked for permissions it doesn't need, and another app could place itself in front of ours (task hijacking). | Permissions blocked; own task affinity. StrandHogg 2.0 remains on unpatched Android 7–9 | Fixed |
| F37 | Low | iOS allowed insecure local connections and declared Face ID without using it. | Both removed | Fixed |
| F38 | Low | Demo buttons were compiled into release builds, and a downloaded data export stayed in the app's cache. | Buttons left out; cache emptied at start | Fixed |
| F39 | Low | Web cookies had no `__Secure-` prefix (ASVS 3.3.1). | Added for the app and the admin page | Fixed |
| F40 | Medium | People sharing one mobile network address could lock each other out (found by the load test). | Signed-in people counted one by one, with a higher ceiling per address (P3) | Fixed |
| F41 | High | **Suspending an organisation warned nobody.** Talent could still write to it, confirm its meeting and be given the address (found by walking through the incident scenario). | Everyone in contact is warned; the conversation shows it; messages, invites and confirmations are refused (`admin.test.ts`) | Fixed |
| F42 | Low | Sign-in can be paused for someone by entering wrong codes for their email. Anyone can also use up the 100 emails a day. | Limits per email and address; alert at 70 emails. A paid email plan removes the second | Accepted |
| F43 | High | Three High advisories in packages that our dependencies pin (`css-select`, `plist`, `glob`). | Patched versions forced in `pnpm-workspace.yaml`. Moderate ones remain in `minimatch` and `esbuild`, both used only while developing and building | Fixed |
| F44 | Info | The website's CSP allows inline styles; admins see IP addresses in the audit log; deleted people's names stay in others' notifications for up to 90 days. | Needed by Next.js; by design; removed by the nightly job | Accepted |

| Scan | Result |
|---|---|
| OWASP ZAP, API and website, on this machine | No failures; one warning each, both in F44 |
| Own fuzzer | 6,110 requests, no 500s |
| MobSF, generated native projects | Android 71/100, iOS 85/100. Its two Android "high" results are false alarms from scanning source instead of a build |
| Semgrep, gitleaks | Nothing found |
| ASVS Level 1 | [ASVS-L1.md](ASVS-L1.md): 52 met, 2 in part, 16 don't apply |

**Still to do before G3, once staging and real builds exist:** ZAP against staging, and MobSF on the final Android and iOS builds (`scripts/mobsf-scan.sh`).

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

A phase isn't finished until its gate passes. Claude prepares the evidence; you approve each gate.

| Gate | When | Must be true |
|---|---|---|
| **G1: Safe to deploy** | End of Phase A (23 Dec) | F1–F5, F7–F10 and F19 fixed, with tests. CI runs SAST, a dependency audit and secret scanning. Branch protection is on. No real personal data has existed anywhere before this gate. |
| **G2: Safe for real users** | End of Phase B (3 Jan) | Production matches §4.7. Sessions, deletion and export work. The audit log is live. A backup has been restored once. The privacy notice and terms are published, naming you as DPO. Every owner account (GitHub, Google Cloud, Cloudflare, Neon, Apple, Google Play, Expo) uses passkeys or 2FA. All Medium findings are fixed or scheduled with a date. |
| **G3: Safe for the public** | Before launch (25 Jan) | Self-run security testing done (§4.18): ZAP full scan, MobSF, access matrix, Claude's full code review, ASVS Level 1 self-assessment. No open Critical or High findings. Store privacy labels and Play Data Safety match the privacy notice. `security.txt` and the disclosure page are live. DMARC at `p=reject`. Incident walk-through done. |
| **G4: Project close** | 26 Feb 2027 | No open High findings. 30 days of monitoring with alerts reviewed. Second restore test and first key rotation done. Runbooks handed over. |

## 4. Controls, area by area

### 4.1 Identity, sign-in and sessions

**Sign-in codes**
- Six digits from `crypto.randomInt`. Store `HMAC-SHA256(pepper, lower(email) + ":" + code)`. The pepper is kept in Secrets Manager and is separate from the JWT keys.
- Codes last 10 minutes, are single-use and allow 5 wrong tries. After that the code is dead and a new one is needed.
- **One exception, for app store reviewers** (`review.ts`), who can't open an inbox. While `review_until` is set, three fixed addresses (`review-talent@`, `review-company@` and `review-agency@talented.sg`) use one random secret code. You approved this on 24 Dec 2026. Its limits, all tested in `review.test.ts`:
  - It works only on accounts that already exist, and the same wrong-try limits and lockout apply.
  - It stops at the end of the chosen day, at most 60 days ahead, and so do the sessions started with it.
  - Each use is in the audit log as `auth.review_code`.
  - Review accounts see only each other's castings and talent, and nobody else sees theirs, on the website included.
  - What's left: someone guessing has about 1 chance in 1,000 for each account in a month, and would reach only sample data.
- **Limits (stored in Postgres; no Redis needed):**
  - At most 3 code requests per email per 15 minutes, and 10 per day.
  - At most 40 code requests per IP per hour (many people share a mobile network's address).
  - At most 20 failed verifications per email per 24 hours, after which the email is locked for 1 hour and the owner is told by email.
- The same response is returned whether or not the email exists (already true).
- The code email shows the code and the device and approximate location that asked for it. It says "Talented will never ask you for this code" and links to "This wasn't me", which ends all sessions. **Built in B3:**
  - The device comes from the User-Agent. It's only displayed.
  - The location comes from Cloudflare's visitor location headers, used only when the request carries the edge secret.
  - The link holds a sealed token (AES-256-GCM, 7 days).
  - The website asks for confirmation before acting, so a mail scanner opening the link does nothing.
  - Confirming cancels the code, ends every session and writes an audit entry.
- Turnstile or hCaptcha on the web sign-in form only after repeated requests from the same IP. Never on the native apps.

**Sessions**
- **Access token:** a JWT that lasts 15 minutes. It carries `sub`, `sid` (session id) and `kid` (key id), uses HS256 with keys rotated every 90 days, and `jwtVerify` keeps the algorithm allow-list.
- **Refresh token:** 256 random bits, stored only as a SHA-256 hash in `sessions` (`id, user_id, family_id, token_hash, device_label, created_at, last_used_at, revoked_at`). No IP address is stored.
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
- At launch each organisation has one user; team accounts with these roles follow after launch.
- **Passkeys** (WebAuthn) are offered to all users after launch. Organisation owners are strongly encouraged to use them; once 80% of owners have one, they become required.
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
2. **Automatic check** against ACRA's free entity data on data.gov.sg: the UEN exists, is live, and the name matches. The admin page shows the result next to each request.
3. **You decide** in the admin page:
   - approve when the ACRA check passes and the email domain matches the company's website
   - otherwise ask for documents (a BizFile extract uploaded through the app) before approving

   There's only one reviewer, so mismatches never get approved on judgement alone.
4. Each decision, with its evidence, is recorded in the audit log. (A separate `org_verifications` table and uploading documents in the app aren't built; ask for documents by email.)
5. **Disputes:** a second registration of the same UEN goes to review, not to "taken". The verified owner wins.
6. Organisations are re-verified every 12 months (by hand: the first is due in 2028). Names can't be changed in the app.
7. **Kill switch:** suspending an organisation ends every member's sessions, hides its castings and freezes its threads. Everyone in contact with it is notified, and the conversation shows a warning.
8. **Limits for new organisations** in their first 30 days: 3 open castings. (A limit of 50 new conversations a day isn't built: an organisation can only write to people who applied or were submitted, and an agency to its own roster.)

### 4.4 Privacy and personal data (PDPA)

- **DPO:** you, as Maak's owner, published as `dpo@talented.sg` before G2. You don't have to be in Singapore, but should answer within Singapore working days (confirm with PDPC guidance).
- **UK GDPR:** Maak is UK-established, so the privacy notice also covers UK GDPR (lawful bases, rights, complaints to the ICO). Check whether Maak must pay the ICO data protection fee (ROADMAP B0.5).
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
- **Access and export:** Account → "Download my data" downloads a JSON file straight away. Photos are listed in it and can be seen in the app.
- **Deletion** (in-app, required by Apple):
  1. Confirm by typing DELETE.
  2. A 14-day grace period, during which the person can cancel it in Account.
  3. Then personal data is removed. Other people's conversations show "Deleted account" and "Message deleted". Media is deleted from storage and the CDN.
  4. Sessions on other devices end straight away; this one stays, so the person can cancel.
- **Where data lives:** Singapore. The database is on Neon in Singapore, the API and website on Google Cloud Run in Singapore (`asia-southeast1`), and photos on Cloudflare R2 with an Asia-Pacific location.
- **Transfers abroad:** each processor is listed in the notice and its standard data processing terms are accepted: Google Cloud, Neon, Cloudflare, Resend, Expo, Sentry and, later, Stripe. Maak (UK) can access the data to run the service, which is itself a transfer the notice must explain.
- **Retention:** see §5. Deletion jobs run daily.

### 4.5 Photos, video and self-tapes

- **At launch, images only.** Self-tapes stay as links from YouTube, Vimeo or Google Drive (F10) until video upload follows after launch.
- **Uploads** go through the API with limits on type (JPEG, PNG, WebP) and size (12 MB). iPhone HEIC photos are converted to JPEG on the phone by the picker, because the server's image library can't decode HEIC. The API:
  1. Lets the decoder decide what the file is (not its name or Content-Type), and refuses anything over 50 megapixels before decoding it (decompression bombs).
  2. **Re-encodes** the image with `sharp`: turned upright from its EXIF orientation, resized (1600 px and a 480 px thumbnail), written as a fresh JPEG with **no metadata at all** (no GPS, camera serial or dates).
  3. Stores the result in a **private** R2 bucket under a key the server chooses: `photos/<user>/<photo>/{full,thumb}.jpg`.
- **Serving:** through signed links that expire within 10 minutes. Nothing is public. Photos are visible to the talent and to verified, unsuspended organisations, and only where that organisation already sees the person: its roster, Scout, applicants to its castings, and packages it chose to send with photos. Public casting pages never carry photos.
- **Built in B6** (21 Dec): the above, tested in `photos.test.ts`, including a phone photo with GPS data coming out clean. Not built yet: the "nobody until I apply" setting and watermarks (after launch).
- **Moderation:** reports go to your admin queue. Automated nudity detection isn't affordable on free tiers; the mitigations are verified-only visibility, report and block, and suspension. Add automated moderation after launch.
- **Limits:** 12 photos per profile, 40 uploads a day.

### 4.6 Messaging, trust and safety

- **Report** on every message, profile, casting and organisation. **Block** on every conversation; a blocked organisation can't contact that person again.
- **Moderation queue** in the admin console covers:
  - held messages (release or confirm)
  - reports
  - flagged media
  - organisation disputes

  With one reviewer, the targets are: held messages and reports within 24 hours (twice-daily checks in launch week). **Held messages stay hidden until reviewed**, so a slow review never exposes talent to a scam message. The app tells users to call the police on 999 if they feel unsafe.
- **Screening:** the rule list in `packages/core/src/safety.ts` stays (maintained by trust and safety, with test cases for every rule). Add:
  - link warnings ("You're leaving Talented"; not built yet)
  - a first-contact rate limit
  - a warning banner when someone asks to move to WhatsApp or Telegram
- **Repeat offenders:** two confirmed fee or deposit attempts automatically suspend the organisation, pending review.
- **No attachments in messages** until the media pipeline (§4.5) covers them.
- **Transparency:** senders see "held for review"; recipients see a safety note, never the content.

### 4.7 Infrastructure (free tiers, Singapore)

- **Accounts:** every provider account (Google Cloud, Neon, Cloudflare, Resend, Expo, Sentry, GitHub, Apple, Google Play) is owned by a Maak email you control, with passkeys or authenticator-app 2FA. Claude gets scoped access for deploys only, never owner rights.
- **Infrastructure as code:** Terraform for Google Cloud, Neon and Cloudflare, reviewed in pull requests and applied from CI.
- **Environments:** separate staging and production projects, each with its own database, bucket and secrets.
- **API and website:** Google Cloud Run in `asia-southeast1`. Each service runs as its own service account with only the permissions it needs, as a non-root user, with no SSH access. Minimum instances is 0 to stay free (a short cold start is the trade-off).
- **Database:** Neon Postgres in Singapore, TLS required, used through a pooled connection string. Separate roles for the app (no DDL) and migrations. **Built in B1–B2:**
  - Migrations run as their own Cloud Run job before each deploy; the API never migrates on a server.
  - The migration job then grants the app role rows only, with no UPDATE or DELETE on `audit_log`. A test on real Postgres checks this.
- **Photos:** Cloudflare R2, private bucket, access through signed links only.
- **Mobile web:** Cloudflare Pages with headers set in `_headers`.
- **Edge protection:** Cloudflare's free DDoS protection and Turnstile; rate limits in the API regardless of the edge. **Built in B1:**
  - Cloudflare adds a secret header to every request it forwards to the API.
  - With `EDGE_SECRET` set, the API refuses requests without it (403). Only `/health` stays open, for Cloud Run's probes.
  - So nobody can call the origin directly to fake an X-Forwarded-For (to dodge per-IP limits) or location headers.
  - Turnstile isn't wired in yet.
- **Detection:** Google Cloud audit logs on, Security Command Center's free tier findings reviewed weekly, GitHub Dependabot alerts on.
- **Budget alerts** at US$1 on Google Cloud and Cloudflare, so a free-tier overrun is noticed straight away.

### 4.8 API hardening

- `@fastify/helmet`, a CORS allow-list (F8), `bodyLimit` of 100 KB (12 MB on the photo upload route only), and request timeouts.
- **Rate limits** (`@fastify/rate-limit` with a Postgres-backed store):
  - 300 requests per minute per user overall, and 3,000 per address
  - stricter limits on auth (§4.1), Scout, package views, posting, messaging and invites
- **Every list has a maximum length.** Paging follows when lists outgrow it.
- **Fixed outbound hosts.** Only these are allowed:
  - Expo push
  - Resend
  - data.gov.sg (ACRA entity data)
  - Stripe (later)

  User-supplied URLs are never fetched (no SSRF).
- **Webhooks** (Resend, later Stripe) have their signatures checked, events are processed idempotently using the event id, and replays are rejected.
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
- **Package links:** they last at most 30 days, can be revoked, record each view (time and approximate location), and are rate-limited for each visitor. The page is `noindex` (already done).
- `/.well-known/security.txt`, and Apple and Android verified-link files so the native apps open their own links (App Links and Universal Links). This avoids custom-scheme hijacking.

### 4.10 Mobile apps

- **No secrets in the app bundle.** Every `EXPO_PUBLIC_*` value is treated as public.
- **Updates:** EAS Build for store binaries. EAS Update over-the-air updates are **code-signed**, so an update that isn't signed is rejected. **Decided in B4:**
  - Expo offers code signing only on paid plans, so the apps take **no over-the-air updates at all** (`updates.enabled: false`, `expo-updates` not installed). No remote code reaches the apps outside a store build.
  - Revisit with a paid plan, or a self-hosted update server with signing.
- **Deep links:** verified links only (§4.9). Route parameters are checked with zod before use.
- **Push notifications** never contain addresses, fees or message text from held messages. The lock-screen preview is limited to "New message from Northbay Films".
- **Android:** `allowBackup: false` (F19), no clear-text traffic. **iOS:** App Transport Security stays at its default (no exceptions).
- **Before each release:** MobSF static scan of both binaries, and the MASVS checklist reviewed.
- **Later:** App Attest and Play Integrity on sign-in, if abuse appears.
- **Certificate pinning is not planned.** It adds outage risk with little gain over TLS plus HSTS. Revisit after the pen test.

### 4.11 Logging, monitoring and audit

- **Pino redaction:** `req.headers.authorization`, `req.headers.cookie`, `body.code`, `body.token`, and any `/public/packages/:token` or invite token in URLs (rewritten to `:redacted`). Email addresses are only logged as an HMAC hash.
- **Sentry** for the API, web and apps, with `beforeSend` scrubbing using the same rules. Session replay stays off.
- **Alerts** (Sentry and UptimeRobot, both free, sending to your phone):
  - 5xx rate above 1%
  - p95 latency above 1 second
  - sign-in code requests above 3× the baseline
  - failed verifications above 3× the baseline
  - held messages above 3× the baseline
  - backup job failure
  - a free-tier usage or budget alert
- **`audit_log` table:** `id, actor_type, actor_id, action, subject_type, subject_id, detail, created_at`.
  - The application role may only `INSERT` and `SELECT` (no `UPDATE` or `DELETE` grants).
  - It covers every admin action, verification decision, suspension, role change, data export, deletion and package creation or revocation.
- **Retention:** application logs 30 days (Cloud Logging default); audit log 2 years in the database; Google Cloud audit logs at their default retention.

### 4.12 Admin page

- At `admin.talented.sg`, not linked from anywhere public. Only your email is on the admin allow-list.
- Sign-in needs your email code **and** an authenticator-app code (TOTP). Admin sessions last 8 hours at most.
- It covers organisation verification, suspensions, held messages, reports and user lookup. It shows only held and reported messages, never whole conversations. Looking at a page isn't logged; every action is.
- There's no bulk export from the admin page.
- Every action is written to the audit log.

### 4.13 Secrets

- Google Secret Manager for each environment. Cloudflare Pages and EAS hold only public configuration. **Built in B1:**
  - The API's secrets are one secret, mounted as a file (`SECRETS_FILE`) that the API loads at start. That keeps the project within Secret Manager's free 6 versions.
  - The migration role's URL is a separate secret, readable only by the migration job's service account.
  - Terraform generates the values. Its state bucket is private, versioned and readable only by the owner.
  - GitHub holds one secret: a Cloudflare token that can only upload Pages deployments. Google Cloud access is keyless, limited to this repository id, the job's GitHub environment and `main`.
- **Rotation:**
  - Database credentials every 90 days
  - JWT keys every 90 days with `kid` overlap
  - The sign-in pepper only on compromise (rotating it invalidates live codes, which is acceptable)
  - Resend and (later) Stripe keys whenever someone's access ends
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
- **Time to fix a vulnerable dependency,** from when we hear of it: Critical 2 days, High 7 days, Moderate 30 days if it runs in production or 90 days if it's only used while building, Low at the next update. Other updates monthly.
- **Dependencies:** Renovate weekly, grouped. Every new dependency is checked for maintenance, licence and install scripts. `pnpm.onlyBuiltDependencies` stays an allow-list (already done).
- **Deploys:** GitHub Actions to Google Cloud through Workload Identity Federation (no stored keys). Staging deploys automatically; production deploys need your approval.
- **DAST:** an OWASP ZAP baseline scan against staging, nightly.

### 4.15 Payments (after launch)

- Billing stays off at launch (free during early access). When it's switched on: a Stripe account under Maak, with Stripe Checkout, Billing and the Customer Portal (hosted pages), so card data never reaches our servers (PCI DSS SAQ A). Check Singapore GST and UK VAT treatment with an accountant first.
- Stripe webhooks follow §4.8. Plan limits are enforced on the server.
- The apps show plan status only, with no purchase links (store rules; see PLAN §9.5).
- The Stripe account uses passkeys or 2FA, and restricted API keys per service.

### 4.16 Backups and disaster recovery

- **Backups:** Neon's built-in restore window, plus a **nightly encrypted `pg_dump`** to a separate private R2 bucket through GitHub Actions. The encryption key is held in GitHub secrets and in your password manager, never next to the backups. Dumps are kept for 30 days.
- **Targets:** data loss of 24 hours at most (better inside Neon's restore window), and service back within 8 hours.
- **Restore test:** before G2, before G4, then every quarter. Restore into a scratch database, run the smoke tests, record how long it took, then delete it.
- **Runbooks:**
  - database restore
  - a provider outage or a free tier ending (re-deploy elsewhere from the infrastructure code and the latest dump)
  - leaked secret
  - lost domain or DNS
  - an Expo or Resend outage

### 4.17 Incident response and breach notification

- **Severity levels:**
  - **SEV1:** personal data exposed, or the service down
  - **SEV2:** a security control failing, but no known exposure
  - **SEV3:** suspicious activity
- **Who:** you are on call; alerts reach your phone. For anything SEV1 or SEV2, open a session with Claude straight away; the runbook has the exact steps for each case.
- **Response steps:**
  1. **Contain:** revoke sessions or keys, suspend accounts, or take the API offline.
  2. **Preserve evidence:** a database branch or snapshot, and exported logs.
  3. **Assess.**
  4. **Notify.**
  5. **Recover.**
  6. **Write-up within 5 working days.**
- **Notification deadlines (confirm both when legal advice is affordable):**
  - **Singapore PDPA:** assess a suspected breach within **30 days**. If it's notifiable (likely significant harm, or **500 or more people**), tell the **PDPC within 3 calendar days** of deciding that, and tell affected people as soon as practicable.
  - **UK GDPR** (if it applies to Maak): tell the **ICO within 72 hours** of becoming aware, unless the breach is unlikely to risk people's rights; tell people without undue delay when the risk is high.
  - The steps, tested queries and templates are in [INCIDENTS.md](INCIDENTS.md).
- **Walk-through** before launch (G3), with the script in INCIDENTS.md. Scenario: a scam agency gets verified and messages 200 talent.

### 4.18 Vulnerability disclosure and testing

- `security@talented.sg`, `security.txt`, and a disclosure page with safe harbour. Reports are acknowledged within 2 working days.
- **Before launch, self-run testing** (no budget for an independent test yet):
  - OWASP ZAP full scan of staging, and a nightly baseline scan
  - MobSF static scans of the iOS and Android builds
  - the access matrix test on every pull request
  - a full code security review by Claude
  - an OWASP ASVS Level 1 self-assessment, recorded in the repository
- **What's left:** self-testing misses things an independent tester would catch. **Book an independent penetration test once there's revenue**, and in any case before billing goes live.
- **Bug bounty:** consider a private programme once the independent test is done.

---

## 5. Data inventory and retention

| Data | Stored in | Who can see it | Kept for | Deleted by |
|---|---|---|---|---|
| Email, name | `users` | The user; organisations they deal with (name only) | Until account deletion | Deletion job |
| Adult confirmation, birth year | `users` | Nobody (used for checks only) | Until account deletion | Deletion job |
| Talent profile (age range, height, languages, region) | `talent_profiles` | Verified organisations; Scout only with opt-in | Until account deletion | Deletion job |
| Photos (self-tapes are links at launch) | R2 media bucket | Verified organisations through signed links | Until removed or the account is deleted | Deletion job |
| Applications and history | `applications` | Talent, the posting organisation, the linked agency | 24 months after the casting closes, then anonymised | Nightly job |
| Messages and invites | `messages` | Thread participants | 24 months after the last message, then deleted | Nightly job |
| Held and reported content | `messages`, `reports` | You (moderator) | 24 months after a decision | Nightly job |
| Sign-in codes | `sign_in_codes` | Nobody | 10 minutes | Expiry check plus hourly purge |
| Sessions | `sessions` | The user (device list) | Ends after 30 days unused or 90 days at most; deleted 30 days later | Nightly job |
| Packages | `packages` | The agency; the client through the link | 30 days after expiry | Nightly job |
| Push tokens | `push_tokens` | Nobody | Until the device unregisters or signs out | Push receipts plus sign-out |
| Notifications | `notifications` | The user | 90 days | Nightly job |
| Organisation verification evidence | Your mailbox, `audit_log` | You (DPO and verifier) | The organisation's life plus 2 years | Manual review |
| Audit log | `audit_log` | You | 2 years | Partition drop |
| Application logs | Google Cloud Logging | You and Claude in sessions | 30 days | Log retention setting |
| Error reports | Sentry (EU, Germany), scrubbed by `packages/core/src/scrub.ts` | You | 30 days | Sentry's retention |
| Encrypted database backups | Private R2 bucket, encrypted with age before upload | You (the private key is only in your password manager) | 30 days | Bucket lifecycle rule |
| Billing records (later) | Stripe; `subscriptions` | Organisation owners and admins | As tax law requires (confirm, likely 5 years) | Manual |

**Not automated yet:** the 24-month deletion of messages, applications and moderated content, and the 2-year deletion of the audit log. Nothing reaches those ages before late 2028, so build it by mid-2028.

The retention periods are proposals. They go into the privacy notice in Phase B; have a lawyer confirm them once there's revenue.
