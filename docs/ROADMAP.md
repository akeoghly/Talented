# Talented: roadmap to project completion

This plan takes Talented from the current MVP (commit `061fc4b`) to a public launch in Singapore, then through 10 weeks of stabilisation to **project completion**. Security is a gate on every phase, not a separate phase. The controls and current findings it refers to are in [SECURITY.md](SECURITY.md); the product plan is in [PLAN.md](PLAN.md).

## At a glance

| Phase | Dates (indicative) | Length | Outcome | Gate |
|---|---|---|---|---|
| **0. Business and legal track** | From now, running alongside | ongoing | Company, name, store accounts, legal review, DPO, processors signed | Feeds G2 and G3 |
| **A. Harden the MVP** | 4 – 22 Jan 2027 | 3 weeks | All Critical and High security findings fixed; CI and branch protection | **G1: safe to deploy** |
| **B. Production foundations** | 25 Jan – 5 Mar 2027 | 6 weeks | AWS Singapore infrastructure, sessions, uploads, admin console, deletion and export, monitoring, backups | **G2: safe for beta users** |
| **C. Complete the product** | 8 Mar – 16 Apr 2027 | 6 weeks | Photos and self-tapes, report and block, teams, bookings, notifications, accessibility, end-to-end tests | Beta entry checklist |
| **D. Closed beta** | 19 Apr – 28 May 2027 | 6 weeks | Design partners using it for real castings; external pen test; load test | Beta exit criteria |
| **E. Launch readiness** | 31 May – 18 Jun 2027 | 3 weeks | Billing, store submissions, go/no-go | **G3: safe for the public** |
| **Public launch** | target **Tue 22 Jun 2027** | — | iOS, Android, mobile web and website live in Singapore | — |
| **F. Stabilise and close** | 21 Jun – 27 Aug 2027 | 10 weeks | Hypercare, passkeys, second restore test, handover | **G4: project close** |

**Project completion: Fri 27 Aug 2027.** After that the product moves to its growth roadmap (see "After completion").

**Assumptions behind the dates**

- **Team:** the in-house team from PLAN §13, with these role codes used in the task tables:

  | Code | Role |
  |---|---|
  | TL | Tech lead, back end and infrastructure |
  | BE | Back-end engineer |
  | RN1, RN2 | React Native engineers |
  | WEB | Web engineer |
  | DES | Product designer (half-time) |
  | QA | QA engineer (part-time) |
  | PM | Founder and product manager |
  | TS | Trust and safety operations (part-time; verification and moderation) |
  | LEGAL | External Singapore lawyer |

- **Start:** the team starts on Mon 4 Jan 2027.
- **Overlap:** Phases B and C overlap for the mobile engineers: RN work in C can start in week 3 of B.
- **Slippage:** if a gate fails, the next phase doesn't start. Dates move; gates don't.

---

## Phase 0: Business and legal track (start now, runs alongside)

These have long lead times and block later gates, so they start before engineering does.

| ID | Task | Owner | Done when | Needed by |
|---|---|---|---|---|
| 0.1 | Incorporate the Singapore Pte Ltd (if not done), open a business bank account | PM | UEN issued | Store accounts, Stripe |
| 0.2 | Choose the final name: ACRA name check, IPOS trademark search and filing, domain, App Store and Play name availability, social handles | PM | Name and domain registered; trademark filed | Phase B (domains, email) |
| 0.3 | D-U-N-S number; Apple Developer Program and Google Play Console as an **organisation** (Google's organisation verification can take weeks) | PM | Both accounts active | Phase B (EAS, push keys) |
| 0.4 | Lawyer review of PLAN §5.3: PDPA, Employment Agencies Act (whether a licence is needed), Workplace Fairness Act and casting wording, contracts with 18–20-year-olds, terms of service, privacy notice, community guidelines and no-fee policy, data retention periods (SECURITY §5) | PM, LEGAL | Written advice; drafts of terms, privacy notice and guidelines | Draft by Phase B week 4; final by G2 |
| 0.5 | Appoint a Data Protection Officer and publish a contact (can be the founder at first) | PM | Named DPO; `dpo@` mailbox | G2 |
| 0.6 | Data processing agreements and a transfer review with AWS, Vercel, Expo, Postmark, Sentry, Stripe | PM, TL | Signed or accepted; listed in the privacy notice | G2 |
| 0.7 | Insurance: professional indemnity and cyber cover | PM | Policy bound | G3 |
| 0.8 | Recruit design partners: 5–10 agencies, 3–5 companies or casting teams; beta agreement (beta terms and NDA) | PM | Signed partners with named contacts | Phase D |
| 0.9 | Apply to GovTech for Singpass and Myinfo onboarding (long lead time) | PM | Application submitted | Phase F (stretch) |
| 0.10 | Select a pen test vendor (CREST-accredited or similar); book Phase D weeks 3–4 | TL, PM | Scope (from SECURITY.md) and date agreed | Phase D |
| 0.11 | Budget sign-off: cloud, tools (Sentry, on-call, Postmark, Vercel), pen test, legal, insurance, store fees | PM | Approved budget | Phase B |

---

## Phase A: Harden the MVP (3 weeks)

Goal: nothing insecure can be deployed by accident, and the codebase has the guard rails (CI, policy module, access tests) that every later phase builds on. **No real personal data exists anywhere until G1 passes.**

| ID | Task | Owner | Done when |
|---|---|---|---|
| A1 | **Secure configuration** (F1, F2). The full set of rules is in the sketch below this table. | TL | Config tests cover every combination; a staging-like configuration without secrets refuses to start |
| A2 | **Rate limiting** with `@fastify/rate-limit` on Redis (an in-memory store only for local runs), using the limits in SECURITY §4.1 and §4.8 (F3) | BE | Abuse tests: code brute force is stopped, email bombing is capped, the global per-user limit works |
| A3 | Sign-in codes stored as HMAC with a pepper; failed attempts counted per email across codes; lockout email (F7) | BE | Tests for lockout and for codes surviving re-requests |
| A4 | **Sessions:** a `sessions` table, 15-minute access JWT with `sid` and `kid`, rotating refresh tokens with reuse detection, `POST /auth/refresh`, `POST /auth/sign-out`, `POST /auth/sign-out-all`, user `status` checked on every request (F5). Mobile app moves to refresh-token handling. | TL, RN1 | Tests cover rotation, reuse revokes the session family, suspended users are refused immediately; the app refreshes silently |
| A5 | **Scout opt-in:** `openToRepresentation` (default false) and a profile toggle; Scout returns only opted-in talent, paginated and rate-limited (F4) | BE, RN2 | Test: talent who haven't opted in never appear |
| A6 | CORS allow-list per environment (F8); Pino redaction of auth headers, cookies, codes and URL tokens (F9) | BE | Log snapshot test shows no secrets |
| A7 | Self-tape links allowed only from YouTube, Vimeo and Google Drive; the domain is shown to casting teams (F10) | BE, RN2 | Schema tests |
| A8 | `android.allowBackup: false`; SecureStore with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (F19) | RN1 | Config reviewed |
| A9 | **Policy module** `policy.ts` and **access matrix test** covering every route × every actor type, with organisation verification enforced on every org write (SECURITY §4.2) | TL | CI fails when a route is missing from the matrix; all current routes covered |
| A10 | **Response schemas** on every route (explicit output types; no spread database rows) | BE | Every route has a response schema; extra fields are dropped |
| A11 | **CI:** GitHub Actions with lint, typecheck, tests (Postgres service container), access matrix, CodeQL, Semgrep, `pnpm audit`, gitleaks, SBOM; Actions pinned to SHAs. Branch protection and CODEOWNERS on `main`. Renovate. | TL | All checks required on pull requests; first Renovate PRs merged |
| A12 | Local development parity: `docker compose` with Postgres 17 and Redis; PGlite stays for unit tests only | BE | `pnpm dev:api` works against compose; README updated |
| A13 | ESLint (TypeScript, React, React Native, security plugin) and Prettier across the monorepo | WEB | Lint clean in CI |
| A14 | Threat model workshop: walk through SECURITY §1 with the whole team; add any new findings to SECURITY §2 | TL, all | Findings logged with severity and phase |

**A1 secure configuration rules**

- An `APP_ENV` setting (`local | test | staging | production`) is required.
- Dev login and returned codes are allowed only when `APP_ENV=local` and the server is bound to localhost.
- Outside `local` and `test`:
  - `JWT_SECRET`, the code pepper and `DATABASE_URL` are required.
  - The database connection must use TLS.
- The server refuses to start on any unsafe combination.

```mermaid
flowchart TD
  start([API starts]) --> env{APP_ENV set?}
  env -- no --> stop1[Refuse to start]
  env -- local or test --> devrule{Dev shortcuts on?}
  devrule -- "yes, local and bound to localhost" --> devok[Dev login and returned codes allowed]
  devrule -- otherwise --> nodev[Dev shortcuts off]
  env -- staging or production --> secrets{JWT_SECRET, pepper and DATABASE_URL set?}
  secrets -- no --> stop2[Refuse to start]
  secrets -- yes --> tls{Database uses TLS?}
  tls -- no --> stop3[Refuse to start]
  tls -- yes --> devset{Dev shortcuts set?}
  devset -- yes --> stop4[Refuse to start]
  devset -- no --> run([Start securely])
```

**Gate G1 (safe to deploy):** F1–F5, F7–F10 and F19 are fixed, with tests. CI is green and required. The threat model is reviewed. Signed by TL.

---

## Phase B: Production foundations (6 weeks)

Goal: a production-grade, monitored, recoverable platform in AWS Singapore, with the operational tools (admin console, deletion, export, audit) that real users require.

### B.1 Infrastructure and delivery

| ID | Task | Owner | Done when |
|---|---|---|---|
| B1 | Terraform: AWS Organizations (`security`, `staging`, `prod`), IAM Identity Center with hardware-key MFA, VPC, RDS Postgres (Multi-AZ in prod, `force_ssl`, 14-day point-in-time recovery), ElastiCache Redis, ECS Fargate API, ALB and WAF, S3 and CloudFront, KMS, Secrets Manager, CloudTrail, GuardDuty, Security Hub, Config (SECURITY §4.7) | TL | `terraform plan` clean in both environments; Security Hub foundational score at least 90% with exceptions documented |
| B2 | Deploy pipeline: GitHub OIDC to AWS; staging deploys on merge; production needs approval; migrations run as a separate step that is backward compatible | TL | A pull request reaches staging automatically and production with one approval |
| B3 | Domains, DNS and TLS for `api.`, `app.` (mobile web), `www.` and `admin.`. Email sending domain with SPF, DKIM and DMARC (start at `p=quarantine`, move to `p=reject` by launch). HSTS preload submitted. | TL | SSL Labs grade A+; DMARC reports flowing |
| B4 | Postmark in production: sign-in code template with device and location info and anti-phishing text; "This wasn't me" link that ends all sessions | BE | Codes are delivered; links tested |
| B5 | EAS: project id, bundle ids, build profiles (development, preview, production), APNs key and FCM v1 credentials, EAS Update with **code signing** | RN1 | Signed preview builds install from TestFlight and Play internal testing; push arrives on real devices |
| B6 | Mobile web hosting at `app.` with the security headers; refresh token in an HttpOnly cookie, access token in memory, CSRF token (F6, F15) | WEB, BE | Security headers test passes; `localStorage` holds no token |
| B7 | Website on Vercel (Singapore region) with CSP using nonces, HSTS and related headers; `no-referrer` on `/p/*` (F15) | WEB | securityheaders.com grade A |

### B.2 Platform capabilities

| ID | Task | Owner | Done when |
|---|---|---|---|
| B8 | **Media pipeline:** presigned uploads to a private bucket, a worker that checks file type, scans for malware, re-encodes (removing EXIF and GPS) and runs moderation labels, then serves through signed CloudFront URLs (SECURITY §4.5) | BE, TL | A JPEG with GPS data comes out clean; an EICAR test file is blocked; flagged images reach the queue |
| B9 | **Audit log:** an append-only table with grants enforced; written by every sensitive action (F13) | BE | The access matrix also checks audit rows for sensitive routes |
| B10 | **Account deletion** (14-day grace) and **data export** (JSON plus media ZIP), in the app and on the web (F14) | BE, RN2 | End-to-end test: a deleted user's sessions are gone, their media is removed, counterparties see "Former member" |
| B11 | Data minimisation: replace date of birth with `adultConfirmedAt` plus birth year (F16); consent records with notice version; marketing opt-in kept separate | BE | Migration applied; consent recorded at sign-up |
| B12 | Push receipts read; dead tokens removed (F18); lock-screen previews contain no sensitive text | BE | Test with a mocked Expo receipt |
| B13 | **Admin console v1** at `admin.` (Next.js): SSO with hardware keys, roles (verifier, moderator, support, admin). Covers organisation verification with evidence and two-person approval for mismatches, the UEN dispute flow (F11), suspensions with the kill switch, the held-message queue, the reports queue, user lookup with "reason required" before viewing messages. No bulk export. (SECURITY §4.3, §4.12) | WEB, BE, TS | TS verifies a test organisation end to end; every action appears in the audit log |
| B14 | Observability: Sentry (API, web, apps) with scrubbing, CloudWatch dashboards and the alerts from SECURITY §4.11, on-call rota in PagerDuty or Opsgenie | TL | Test alert pages the on-call phone; no personal data in Sentry events |
| B15 | Backups: AWS Backup copies to the `security` account; **first restore test** done and timed (SECURITY §4.16) | TL | Restore under 4 hours; runbook written |
| B16 | Legal pages live: terms, privacy notice (with DPO contact and processors), community guidelines, no-fee policy; linked at sign-up and in the app's account screen | PM, LEGAL, WEB | Lawyer has approved them; versions recorded |

**Gate G2 (safe for beta users):**
- All of B1–B16 are done.
- All Medium findings are fixed or scheduled with a date.
- The DPO is appointed and the processor agreements are in place (0.5, 0.6).

Signed by TL and PM.

---

## Phase C: Complete the product (6 weeks)

Goal: everything a design partner needs to run real castings end to end, finished to store quality.

| ID | Task | Owner | Done when |
|---|---|---|---|
| C1 | **Profile editing** for talent: photos (up to 12) and reel through the media pipeline, comp card view, visibility settings (who can see photos, open to representation), height and languages | RN1, BE, DES | Upload works on iOS and Android with progress and retry |
| C2 | **Self-tape upload** in the apply flow (record with the camera or pick a file), replacing links | RN2, BE | Self-tape is required where the role needs it; plays back for the casting team through a signed URL |
| C3 | **Report and block** on messages, profiles, castings and organisations; feeds the moderation queue; blocked organisations can't re-contact (F12) | RN1, BE | Store-rule check complete; moderation queue receives reports |
| C4 | **Organisation teams:** invite by email, roles (owner, admin, member), remove a member (their sessions end), ownership transfer with a fresh sign-in | BE, RN2, WEB | Access matrix updated; invite tokens single-use and hashed |
| C5 | **Representation management:** agencies invite talent to their roster, talent accept, either side ends it (removed from open threads, F17), divisions and notes | BE, RN1 | Flows tested; history kept in the audit log |
| C6 | **Booking sheet:** when booked, both sides confirm the date, call time, fee, usage and agency fee; it shows in the app and in email; ICS calendar file | BE, RN2, DES | Both parties confirm; a change needs re-confirmation |
| C7 | **Castings:** drafts, edit (talent are told of material changes), duplicate, close; posting limits for new organisations (SECURITY §4.3) | BE, RN1 | Changes to the fee or dates notify every applicant |
| C8 | **Notifications:** an in-app centre, preferences per event, email for key events (for mobile web users), quiet hours | BE, RN2 | Preferences are respected in tests |
| C9 | **Devices screen:** list sessions, sign one out, sign out everywhere | RN1 | Works with A4 sessions |
| C10 | **Messaging polish:** link warnings, a banner when someone asks to move to WhatsApp or Telegram, first-contact rate limit, read states, pagination | RN2, BE | Screening rule tests extended |
| C11 | **Accessibility:** VoiceOver and TalkBack labels, Dynamic Type up to the largest sizes, contrast checks, 44-point targets, reduced motion | RN1, RN2, DES | Audit checklist passes on both platforms |
| C12 | Empty, error, offline and slow-network states on every screen; React Query retry and persistence | RN1, RN2 | QA script passes in airplane mode |
| C13 | **Brand assets:** app icon, splash, store screenshots, website imagery (final name from 0.2) | DES | Assets in the repository; store listings drafted |
| C14 | **End-to-end tests:** Maestro flows for the 6 key journeys on iOS and Android; Playwright for the website and mobile web; run nightly on staging | QA | Green nightly runs for a week |
| C15 | **Product analytics** with privacy in mind (self-hosted or a Singapore- or EU-hosted tool, no advertising IDs, consent on the web); dashboard for the PLAN §14 success metrics | WEB, PM | Dashboard shows funnel metrics from staging |
| C16 | **Performance:** pagination everywhere, image sizes from the CDN, app cold start under 2.5 s on a mid-range Android phone, API p95 under 300 ms | TL, RN1 | Budgets measured and recorded |

**Beta entry checklist:**
- C1–C14 are done.
- The App Review demo accounts exist in an isolated review organisation. These are real accounts in production, not dev login.
- The TS rota and service levels are agreed.

---

## Phase D: Closed beta (6 weeks)

Goal: prove the product with real castings, and find security and reliability problems before the public does.

| ID | Task | Owner | Done when |
|---|---|---|---|
| D1 | Distribute through TestFlight (external testing) and Play closed testing; mobile web open to invited users only (invite codes) | RN1, PM | All design partners installed |
| D2 | Onboard and **verify** the design-partner organisations through the real verification flow; invite 150–300 talent through partner agencies | TS, PM | Partners verified; talent onboarded |
| D3 | Trust and safety live: held messages within 4 working hours, reports within 24 hours; weekly review of the screening rules | TS | Service levels met for 4 consecutive weeks |
| D4 | Weekly release train: JS fixes through signed EAS Update, native builds every 2 weeks; feedback triaged weekly with partners | All | Release notes for each release |
| D5 | **External penetration test** (weeks 3–4): API, web, admin, iOS, Android; scope from SECURITY.md; fixes and **retest** | TL, vendor | Report received; Critical and High fixed and retested |
| D6 | **Load test** with k6 at 10× the beta peak (sign-in, feed, apply, messaging); check WAF and rate limits under load | TL | p95 within budget; no errors from the limits on normal traffic |
| D7 | Support: in-app help, `support@` mailbox, FAQ, canned replies for scams and verification questions | PM, TS | Help reachable from every screen in the account section |
| D8 | **Incident-response tabletop** (SECURITY §4.17) with the scam-agency scenario | TL, PM, TS | Gaps logged and fixed |
| D9 | Mid-beta and end-of-beta metric reviews against PLAN §14 | PM | Decision recorded: launch, extend or adjust |

**Beta exit criteria (proposed; adjust with partners):**
- At least 30 real castings posted.
- Median of 10 or more fitting applicants per casting within 72 hours.
- Crash-free sessions of at least 99.5%.
- No SEV1 incidents in the last 3 weeks.
- No open Critical or High pen test findings.

---

## Phase E: Launch readiness (3 weeks)

| ID | Task | Owner | Done when |
|---|---|---|---|
| E1 | **Billing:** Stripe Checkout, Billing and the Customer Portal on the website; plans from PLAN §9 (free during early access, prices switched on later by flag); plan limits enforced on the server; webhooks verified and idempotent; GST settings ready for registration (SECURITY §4.15) | BE, WEB | Test-mode purchases and cancellations work end to end; the apps show plan status only, no purchase links |
| E2 | **App Store submission:** privacy labels matching the PDPA notice, age rating (likely 17+ or 18+), review notes, review demo accounts per role, account deletion in the app, report and block, terms and privacy links | RN1, PM | Submitted; any rejection fixed within 48 hours |
| E3 | **Google Play submission:** Data Safety form, content rating, target API level, organisation account checks, closed to production track | RN2, PM | Approved for production |
| E4 | Website at launch quality: final copy, SEO, sitemap of public casting pages, Open Graph images, `security.txt`, vulnerability disclosure page | WEB, PM | Lighthouse 90+ on all categories; VDP live |
| E5 | Operations readiness: on-call rota for launch weeks, status page, runbooks reviewed, support macros | TL, PM | Runbooks signed off |
| E6 | Launch plan: agency and casting director outreach, talent communities, ad schools, press (PLAN §13) | PM | Calendar and owners set |
| E7 | **Go/no-go meeting** with the checklist below | PM, TL | Decision recorded |

**Gate G3 (safe for the public) and the go/no-go checklist:**
- Pen test Critical and High findings are fixed and retested.
- The ZAP baseline scan is clean.
- The MobSF scans have been reviewed.
- The incident-response tabletop is done.
- The second backup restore test has passed.
- Store privacy labels and the Data Safety form match the privacy notice.
- `security.txt` and the disclosure page are live.
- DMARC is at `p=reject`.
- Every admin user has hardware-key MFA.
- Alerts were tested within the last 7 days.
- Signed by TL and PM.

---

## Phase F: Stabilise and close (10 weeks)

| ID | Task | Owner | Done when |
|---|---|---|---|
| F1 | **Hypercare** (weeks 1–2): daily triage of crashes, errors, support and held messages; hotfix path through signed OTA | All | Error budget back to normal |
| F2 | **Passkeys** (WebAuthn) for all users; strongly encouraged for organisation owners (SECURITY §4.1) | BE, RN1 | Passkey sign-in on iOS, Android and web |
| F3 | **Singpass and Myinfo** for talent age and name (stretch; depends on 0.9) | BE, RN2 | Live, or the slip is documented with a new date |
| F4 | Client shortlist approval links (packages v2, PLAN §13 phase 1.5): clients pick favourites on the package page without an account | WEB, BE | Agencies see client picks |
| F5 | Security operations: first **key rotation** (JWT `kid`, database credentials), restore test, access review (remove stale admin and AWS access), dependency and SBOM review | TL | All done and logged |
| F6 | Cost and performance review: right-size compute and the database, check CloudFront and S3 costs, set budget alerts | TL | Monthly cost within budget with alerts set |
| F7 | Interface polish from beta and launch feedback (top 10 issues) | RN1, RN2, DES | Shipped |
| F8 | **Documentation and handover:** architecture document, runbooks, on-call guide, onboarding guide for new engineers, updates to SECURITY.md | TL | A new engineer can deploy to staging in one day using the docs |
| F9 | Project close report: outcomes against PLAN §14, open risks, the growth roadmap | PM | Report shared |

**Gate G4 (project close):**
- No open High findings.
- 90 days of monitoring with alerts reviewed.
- Key rotation and the restore test are done.
- The runbooks are handed over.

Signed by TL and PM.

---

## Definition of "project complete"

All of these are true:

1. Talented is live in Singapore on the App Store, Google Play, mobile web and the website, and is used by talent, agencies and companies for real castings.
2. Every flow in PLAN §11 works in production, with end-to-end tests running nightly.
3. Gates G1–G4 have passed and are signed.
4. Billing is ready to switch on, with plan limits enforced on the server.
5. The legal pages, DPO, processor agreements and data retention jobs are live.
6. The team can run the platform from the runbooks: deploy, restore, rotate keys, respond to incidents and moderate content.

## After completion (growth roadmap, not in scope)

- WhatsApp notifications for mobile web users.
- Self-tape recorder with sides.
- Callback and fitting scheduling.
- Recommendations.
- Organisation analytics.
- A Chinese-language interface.
- More categories (film and TV, events, music).
- Malaysia and other regional markets (usage territories are already modelled).
- Optional payments through Stripe Connect and PayNow, if users ask for them.
- A private bug bounty 6 months after launch.

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| A scam organisation passes verification | Medium | High | Two-person approval on mismatches, limits for new organisations, screening, report and block, automatic suspension of repeat offenders, kill switch |
| Store rejection (user content, account deletion, metadata) | Medium | Medium | Store checklist in C3, B10 and E2; review demo accounts; submit 3 weeks before the launch date |
| The Employment Agencies Act turns out to require a licence | Low–Medium | High | Lawyer advice in 0.4 before beta; adjust features or apply for a licence |
| Singpass onboarding takes longer than planned | High | Low | It's a stretch goal in F3; email codes plus 18+ confirmation cover launch |
| Not enough castings or applicants (liquidity) | Medium | High | Design partners bring real castings and rosters; agencies drive talent sign-up; beta exit criteria |
| Team capacity or a key person leaving | Medium | High | Documentation as we go, pairing, runbooks; the phase dates flex, the gates don't |
| Pen test finds serious issues late | Low–Medium | Medium | Threat model in A14, CI security scans, ZAP nightly, pen test in mid-beta (not just before launch) |
| Breaking changes in an Expo SDK or library upgrade | Medium | Low | Renovate grouping, one SDK upgrade per quarter, end-to-end tests |
| Cloud costs over budget | Low | Medium | Budgets and alerts from Phase B, right-sizing in F6 |

## Decisions needed from you

1. **Final name and domain** (0.2): blocks domains, email and brand assets in Phase B and C.
2. **Company status:** is the Pte Ltd already incorporated (0.1)?
3. **Launch date and budget:** confirm the target of 22 June 2027 and approve the budget lines (0.11).
4. **Hosting:** AWS Singapore for the API, data and files, and Vercel for the website (recommended in SECURITY §4.7).
5. **DPO:** the founder at first, or someone else (0.5)?
6. **Trust and safety staffing:** who does verification and moderation during beta (part-time hire or the founder)?
7. **Singpass:** keep it as a post-launch stretch goal (recommended), or make it a launch requirement (adds risk to the date)?
