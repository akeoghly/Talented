# talented: roadmap to launch and project completion

**talented** is a product of **Maak**, a UK company. It launches in Singapore at **talented.sg**.

This plan takes the MVP (commit `061fc4b`) to a **January 2027 launch**, then four weeks of stabilisation to project completion. It's built around three facts:

- **No cash budget.** Hosting uses free tiers. Only the costs that can't be avoided are listed (see "Costs").
- **A team of two.** You run the company and the operational roles; I (Claude) do the engineering, drafting and testing in our sessions.
- **Security doesn't shrink with the budget.** Every phase still ends with a security gate. Where a paid control isn't affordable, the plan uses a free equivalent and says what risk is left. Controls and findings are in [SECURITY.md](SECURITY.md).

## At a glance

| Phase | Dates | Outcome | Gate |
|---|---|---|---|
| **A. Fix security problems** | Thu 17 – Wed 23 Dec 2026 | Critical and High findings fixed; CI and branch protection | **G1: safe to deploy** |
| **B. Production on free tiers** | Thu 24 Dec 2026 – Sun 3 Jan 2027 | Live in Singapore with real email, push, photo uploads, admin page, deletion and export, backups | **G2: safe for real users** |
| **C. Test and submit** | Mon 4 – Fri 15 Jan | Security testing, partner testing, store listings; apps submitted by **Wed 13 Jan** | **G3: safe for the public** |
| **D. Launch** | **Tue 26 Jan 2027** | iOS, Android, mobile web and website live; soft launch with design partners | — |
| **E. Stabilise and close** | 26 Jan – Fri 26 Feb | Daily checks, fixes, second restore test, handover | **G4: project close** |

**Project completion: Fri 26 Feb 2027.** The full feature list from PLAN §13 continues after that (see "After launch").

**Why a soft launch.** The apps go public in the stores in January, but we only invite the design-partner agencies and their talent at first. Organisations need your approval before they can post, so growth is naturally paced to what one reviewer can handle. Broader marketing starts in February, once the first weeks are clean.

**The dates depend on outside reviews.** Apple's enrolment and app review, and Google's organisation verification and app review, run on their own schedules, and the holidays slow them down. Starting the store accounts this week (B0 below) is the single most important thing for the January date. If a review slips, launch moves; the gates don't.

## Who does what

| Role | Who | Notes |
|---|---|---|
| Owner, Data Protection Officer, organisation verifier, moderator | **You** | These must be a named, reachable, accountable person (see below). I build the tools so this takes about 15–20 minutes a day. |
| Engineering, infrastructure as code, testing, document drafting, security reviews | **Claude** | I work when you open a session. I can't watch production, read the inbox, or respond to an incident on my own; alerts go to your phone. |

**Why I can't be the DPO or the moderator.** Singapore's PDPA requires the organisation to designate a person who individuals and the PDPC can contact, and who answers for Maak's compliance. Breach rules also have short deadlines (SECURITY §4.17). I only exist inside sessions you start: I can't receive emails, notice a breach, or act within a deadline unprompted, and I can't be accountable for Maak. So you hold these roles. I take on the work behind them: drafting every notice and reply template, automating the organisation checks, and preparing each day's queue so your part is approve, reject or escalate.

## Costs

| Item | Cost | Can it be avoided? |
|---|---|---|
| Apple Developer Program (Maak as an organisation) | US$99 a year | No, not for an iPhone app |
| Google Play Console (Maak as an organisation) | US$25 once | No, not for an Android app |
| talented.sg domain | Registrar price, usually tens of SGD a year | No. A non-Singapore registrant also needs a Singapore administrative contact, which many registrars offer as a service (check before buying) |
| Hosting, database, storage, email, errors, uptime, CI | US$0 on free tiers | Yes. Google Cloud and Cloudflare ask for a card even on free tiers; we set budget alerts at US$1 so nothing is charged without you knowing |
| Lawyer review, independent penetration test, insurance | Not in budget | Replaced for now (see SECURITY §4.18 and Phase B); recommended once there's revenue |

**If you'd rather spend nothing at all:** launch the mobile web app and website in January, without the store apps (so no push notifications). The store apps follow when you're ready for the US$124.

## Recommended stack (US$0 hosting)

You asked me to choose, so I've picked a stack that keeps data in Singapore, has few vendors, and needs no servers to patch.

| Part | Service | Why |
|---|---|---|
| API and website | **Google Cloud Run**, Singapore (`asia-southeast1`) | Free tier covers launch volume; scales to zero; TLS and patching handled by Google |
| Database | **Neon Postgres**, Singapore | Free tier; TLS required; restore window; nightly backups added by us |
| Photos | **Cloudflare R2**, private bucket, Asia-Pacific location | Free storage tier and no download fees; signed links only |
| Mobile web app | **Cloudflare Pages** at `app.talented.sg` | Free, static, security headers set by us |
| DNS and protection | **Cloudflare** (free plan) | DNS, DDoS protection, Turnstile anti-bot |
| Secrets | **Google Secret Manager** | Keys never in code or CI logs |
| Email (sign-in codes) | **Resend** free tier | Simple API; enough for launch (check the daily cap) |
| Push and app builds | **Expo EAS** free tier | Push is free; builds are limited each month, so we batch them |
| Errors and uptime | **Sentry** free plan; **UptimeRobot** free | Alerts to your phone |
| CI and deploys | **GitHub Actions** with keyless deploys (Workload Identity Federation) | No long-lived cloud keys |

Free-tier limits change, so I'll check each one at setup (B1) and note it in the runbook. Rate limits are stored in Postgres rather than Redis: one less vendor and one less thing to secure.

---

## Phase A: Fix security problems (17 – 23 Dec)

Goal: nothing insecure can be deployed by accident. **No real personal data exists anywhere until G1 passes.**

**Status (16 Dec):** A1–A8 are done. The results, what moved to Phase B, and your A9 checklist are in [G1.md](G1.md).

| ID | Task | Who | Done when |
|---|---|---|---|
| A1 | **Secure configuration** (F1, F2). The rules are in the sketch below. | Claude | Config tests cover every combination |
| A2 | **Rate limiting** stored in Postgres, with the limits in SECURITY §4.1 and §4.8 (F3) | Claude | Abuse tests pass: code guessing stopped, email bombing capped |
| A3 | Sign-in codes stored as HMAC with a pepper; failed tries counted per email across codes; lockout email (F7) | Claude | Tests pass |
| A4 | **Sessions:** 15-minute access tokens, rotating refresh tokens with reuse detection, sign out and sign out everywhere, user status checked on every request (F5); app updated | Claude | Tests pass; the app refreshes silently |
| A5 | **Scout opt-in:** "Open to representation" (default off) with a profile toggle (F4) | Claude | Talent who haven't opted in never appear |
| A6 | CORS allow-list (F8); log redaction of tokens and codes (F9); self-tape links limited to YouTube, Vimeo and Google Drive (F10); Android backup off (F19) | Claude | Tests and config checks pass |
| A7 | **Policy module and access matrix test** covering every route and every kind of user (SECURITY §4.2); response schemas on every route | Claude | CI fails if a route is missing from the matrix |
| A8 | **CI:** lint, typecheck, tests against real Postgres, access matrix, CodeQL, Semgrep, `pnpm audit`, gitleaks; Actions pinned; Renovate | Claude | All checks pass |
| A9 | **Branch protection** on `main`, and passkeys on your GitHub, Google, Cloudflare, Apple and Expo accounts | You (I'll give you a checklist) | Done |

**A1 secure configuration rules**

- An `APP_ENV` setting (`local | test | staging | production`) is required.
- Dev sign-in and returned codes only work with `APP_ENV=local` on localhost.
- Outside local and test:
  - secrets and `DATABASE_URL` are required
  - the database connection must use TLS
- The server refuses to start on any unsafe combination.

```mermaid
flowchart TD
  start([API starts]) --> env{APP_ENV set?}
  env -- no --> stop1[Refuse to start]
  env -- local or test --> devrule{Dev shortcuts on?}
  devrule -- "yes, local and bound to localhost" --> devok[Dev sign-in and returned codes allowed]
  devrule -- otherwise --> nodev[Dev shortcuts off]
  env -- staging or production --> secrets{Secrets and DATABASE_URL set?}
  secrets -- no --> stop2[Refuse to start]
  secrets -- yes --> tls{Database uses TLS?}
  tls -- no --> stop3[Refuse to start]
  tls -- yes --> devset{Dev shortcuts set?}
  devset -- yes --> stop4[Refuse to start]
  devset -- no --> run([Start securely])
```

**Gate G1 (safe to deploy):** F1–F5, F7–F10 and F19 fixed with tests, and CI green. You approve after I show you the results.

---

## Phase B: Production on free tiers (24 Dec – 3 Jan)

**Status (21 Dec):** all of B1–B14 are built and tested: 196 API tests on PGlite and Postgres 16, 35 core tests, 8 mocked Terraform tests, and a timed restore drill. F6, F11–F16 and F18 are fixed. B1–B4, B11 and B12 are written as code and checked here, but they need your accounts to apply: follow [RUNBOOK.md](RUNBOOK.md) steps 1–11.

**Still to do for gate G2 (you):**
- Apply the infrastructure (RUNBOOK steps 1–9), then monitoring (step 10) and backups (step 11). The gate checks are the test alert reaching your phone and your own restore drill on Neon.
- Fill in Maak's registered name, company number and registered office in `apps/web/lib/company.ts`. The legal pages say "to be added" until then.
- Read the legal pages (`/terms`, `/privacy`, `/guidelines`, `/no-fees`). They are drafts from public PDPC and ICO guidance, **not legal advice**. Points a lawyer should confirm: Singapore law and courts in the terms, the business liability cap, the retention periods, and whether the ICO fee applies.
- When you sign up to UptimeRobot, check its free plan allows a business site (RUNBOOK step 10).

**Later, with a date:** the privacy notice promises that applications are anonymised, and messages and held content deleted, 24 months on. The first data reaches that age in January 2029; the jobs must exist before then. It's E6 in Phase E.

**What changed from the plan in B11–B14:**
- **Sentry in the EU (Germany), and three layers of privacy.** Sentry's own data collection is off, our scrubber (`packages/core/src/scrub.ts`) cleans every event, and Sentry's server-side scrubbing is on. Spike alerts count events per hour in Postgres and send one alert per hour when a threshold is passed.
- **Backups are locked for 14 days.** The backup job's key can write but not delete or overwrite inside that window, so a leaked key can't destroy recent backups.
- **Store screenshots use the demo data,** so faces are placeholders. Retake them with `scripts/store-screenshots.cjs` once design partners have real photos (with their permission).

**What changed from the plan in B1–B4:**
- **No over-the-air app updates.** Expo signs them only on its paid plans, and SECURITY §4.10 requires signed updates. Fixes ship as store builds instead.
- **Cloudflare in front of Cloud Run.** The API refuses any request that didn't come through Cloudflare (an edge secret), so client IPs and location headers can be trusted.
- **Staging uses `staging-…` host names,** because Cloudflare's free certificate covers one level of sub-domain.

### B0. Accounts and registrations (you, starting this week)

These have the longest waits, so they start now, alongside Phase A.

| ID | Task | Done when |
|---|---|---|
| B0.1 | **Apple Developer Program as Maak** (organisation). Needs a D-U-N-S number for Maak; Apple can request one for free, but it can take days | Enrolled |
| B0.2 | **Google Play Console as Maak** (organisation). Organisation accounts need verification, which can take days | Verified |
| B0.3 | Register **talented.sg** (with a Singapore administrative contact service if the registrar requires it); move DNS to Cloudflare | Domain active on Cloudflare |
| B0.4 | Sign up for Google Cloud, Neon, Cloudflare, Resend, Expo, Sentry and UptimeRobot with a Maak email; turn on passkeys or authenticator-app 2FA everywhere; budget alerts at US$1 | Accounts ready; I get scoped access only (no owner keys) |
| B0.5 | Maak's **UK data protection fee** to the ICO: Maak is UK-based, so UK GDPR probably applies alongside Singapore's PDPA. Use the ICO's online self-assessment to check whether the fee applies | Fee paid, or exemption confirmed |
| B0.6 | Mailboxes on talented.sg: `support@`, `dpo@`, `security@` (forwarding to you is fine; Cloudflare Email Routing is free) | Test emails arrive |
| B0.7 | Confirm 3–5 design-partner agencies and 1–2 companies for January testing | Named contacts |

### B1. Build (Claude)

| ID | Task | Done when |
|---|---|---|
| B1 | **Infrastructure as code** (Terraform) for Google Cloud, Neon and Cloudflare: Cloud Run services for the API and website (Singapore), Secret Manager, keyless GitHub deploys, R2 bucket, Pages project, DNS for `api.`, `www.`, `app.` and `admin.` | Staging and production created from code; free-tier limits recorded in the runbook |
| B2 | Deploy pipeline: staging on merge, production with your approval; migrations as a separate step | A change reaches production with one approval |
| B3 | Email: Resend with SPF, DKIM and DMARC on talented.sg (DMARC `p=reject` by launch); sign-in code email with device and location info and a "This wasn't me" link | Codes arrive; mail-tester score 9/10 or better |
| B4 | EAS: project id, bundle ids, APNs key and FCM credentials, signed over-the-air updates | Preview builds install on test phones; push arrives |
| B5 | Mobile web at `app.talented.sg`: refresh token in an HttpOnly cookie, nothing in `localStorage` (F6); security headers on the website and the app (F15) | securityheaders.com grade A |
| B6 | **Photo uploads** (images only at launch): size and type limits, re-encoded on the server (strips location data), private R2 storage, signed links that expire in 10 minutes. Photos visible only to verified organisations | A photo with GPS data comes out clean |
| B7 | **Admin page** at `admin.talented.sg` for you only: email code plus authenticator-app code; verify or reject organisations (with an automatic check against ACRA's free entity data on data.gov.sg), suspend accounts, review held messages and reports. Every action is written to the audit log (F11, F13) | You verify a test organisation end to end |
| B8 | **Report and block** in the app (F12); held messages stay hidden until you release them | Reports reach the admin page |
| B9 | **Account deletion** (14-day grace) and **data export** in the app (F14); date of birth replaced by an adult flag and birth year (F16); push token clean-up (F18) | End-to-end test passes |
| B10 | **Profile editing** for talent (photos, height, languages, region, visibility) | Works on iOS, Android and web |
| B11 | **Monitoring:** Sentry with personal data scrubbed; uptime checks; alerts to your phone for downtime, error spikes and sign-in spikes | A test alert reaches your phone |
| B12 | **Backups:** Neon's restore window plus a nightly encrypted database dump to R2 through GitHub Actions; **first restore test** | Restore done and timed; runbook written |
| B13 | **Legal pages** drafted by me: terms of service (Maak as the contracting company), privacy notice covering PDPA and UK GDPR (you as DPO, every processor listed), community guidelines, no-fee policy. They're drafted from public PDPC and ICO guidance and **are not legal advice**; launching without a lawyer's review is a risk you accept, and I recommend a review once there's revenue | Pages live and linked at sign-up |
| B14 | Brand: footer "talented is a product of Maak"; app icon, splash and store screenshots | Assets in the repository |

**Gate G2 (safe for real users):**
- All of B1–B14 are done.
- The restore test has passed.
- Legal pages are live.
- Your accounts all use passkeys or 2FA.

You approve before any design partner signs in.

---

## Phase C: Test and submit (4 – 15 Jan)

| ID | Task | Who | Done when |
|---|---|---|---|
| C1 | **Security testing**, in place of an independent pen test for now: OWASP ZAP full scan of staging, MobSF scans of both app builds, the access matrix, a full code security review by me, and an OWASP ASVS Level 1 self-assessment. Findings are logged in SECURITY §2 | Claude | No open Critical or High findings |
| C2 | **Partner testing:** design partners use TestFlight and Play internal testing for real castings; daily fixes | You, Claude | At least 3 castings run end to end |
| C3 | Accessibility check (screen readers, large text, contrast, touch targets) and empty, error and offline states | Claude | Checklist passes |
| C4 | Load test at 10× expected launch traffic; confirm we stay inside the free tiers | Claude | Within limits; no errors from rate limits on normal use |
| C5 | **Store listings:** App Store privacy labels and Google Play Data Safety form matching the privacy notice; 18+ age rating (Apple's questions answered by Tue 12 Jan); review notes; review accounts in a separate review organisation (real production accounts, not dev sign-in) | Claude drafts, you submit | **Submitted by Wed 13 Jan** |
| C6 | `security.txt`, a vulnerability disclosure page, and incident-response templates (SECURITY §4.17); a 30-minute walk-through of the scam-agency scenario together | Claude, you | Live; walk-through done |

**Status on 23 Dec 2026**

| ID | Done | Left |
|---|---|---|
| C1 | Code review, local scans, [ASVS Level 1](ASVS-L1.md), findings F21–F44 in SECURITY §2 | ZAP on staging and MobSF on the final builds |
| C2 | | Partner testing |
| C3 | [Checklist](ACCESSIBILITY.md), app states | 15 minutes with a screen reader on each phone |
| C4 | [Load test](LOAD.md): passes at 10× | Repeat on staging. Neon and Resend need paid plans before a busy public month |
| C5 | [Drafts](STORE.md) | Set up the review accounts; submit |
| C6 | `security.txt`, disclosure page, [incident plan](INCIDENTS.md) | The 30-minute walk-through together |

**Found on 24 Dec 2026, not built:** a real agency can't add talent to its roster. Only the demo data has rosters, so on production agencies can't submit talent, see calendars or send packages of their people. It needs an invitation that the talent accepts. Agencies can't join in partner testing (C2) without it.

**Gate G3 (safe for the public):**
- No open Critical or High findings.
- The ZAP and MobSF results have been reviewed.
- The store privacy answers match the privacy notice.
- DMARC is at `p=reject`.
- Alerts were tested within the last 7 days.
- The incident walk-through is done.

---

## Phase D: Launch (Tue 26 Jan 2027)

- Store listings go live. Design-partner agencies and their talent are invited, the website announces it, and `app.talented.sg` opens.
- During the first week you check the admin queue twice a day (morning and evening, Singapore time). I'm on standby in sessions for fixes.
- **Go/no-go on Mon 25 Jan:** G3 has passed, both store apps are approved, and the last restore test is less than 30 days old.

## Phase E: Stabilise and close (26 Jan – 26 Feb)

| ID | Task | Who | Done when |
|---|---|---|---|
| E1 | Two weeks of daily checks: crashes, errors, support, the held-message queue; fixes through store builds (no over-the-air updates; see Phase B) | You, Claude | Error levels back to normal |
| E2 | Second restore test; first rotation of the signing keys and database password; review who has access to every account | Claude, you | Done and logged |
| E3 | The top 10 fixes and polish items from partner feedback | Claude | Shipped |
| E4 | Runbooks and docs: deploy, restore, rotate keys, incident response, moderation guide, and how to onboard a new engineer later | Claude | Written in the repository |
| E5 | Close report against PLAN §14 and the after-launch plan | Claude drafts, you approve | Shared |
| E6 | **Retention jobs for 24-month data:** anonymise applications 24 months after the casting closes; delete messages 24 months after a conversation's last message, and held or reported content 24 months after the decision (privacy notice, SECURITY §5). Needed before January 2029 | Claude | Jobs in the nightly sweep, with tests |

**Gate G4 (project close):**
- No open High findings.
- 30 days of monitoring with alerts reviewed.
- Restore test and key rotation are done.
- Runbooks are complete.

---

## In January, and after launch

To hit January safely, these move after launch. Nothing here is security-critical; the safety features stay in.

| In for January | After launch (February onwards) |
|---|---|
| Talent, agency and company flows that already work | Video self-tape upload (links stay until then) |
| Agency protection, scam screening, report and block | Team accounts (several people per organisation) |
| Photo uploads (images) | Booking sheet confirmed by both sides |
| Admin page, verification, moderation | Notification preferences and email digests |
| Account deletion and export | Passkeys for all users |
| Legal pages, security headers, monitoring, backups | **Singpass and Myinfo** (as you decided) |
| | Billing through Stripe under Maak, once plans switch on |
| | Independent pen test and lawyer review, once there's revenue |
| | Client shortlist links, Chinese interface, more categories, Malaysia |

## Definition of "project complete"

1. talented is live in Singapore on the App Store, Google Play, `app.talented.sg` and `talented.sg`, with real castings running.
2. Gates G1–G4 have passed and are recorded.
3. Legal pages and data retention jobs are live, and you're named as DPO.
4. Runbooks let you (or a future engineer, with me) deploy, restore, rotate keys, respond to incidents and moderate.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Apple or Google enrolment or review slips past January | **High** | Medium | Start B0 this week; submit by 13 Jan; fall back to mobile web on 26 Jan if a store is late |
| One person can't keep up with verification and moderation | Medium | High | Held messages stay hidden until reviewed (fails safe); organisations can't post until approved; soft launch; limits on new organisations |
| A scam organisation gets verified | Low–Medium | High | Automatic ACRA check; mismatched email domains need documents; screening, report, block, suspension kill switch |
| Free-tier limits hit, or a free tier changes | Medium | Medium | Usage alerts; costs noted in the runbook; the infrastructure code makes moving providers practical |
| No lawyer review of terms and privacy notice | Medium | Medium | Drafted from PDPC and ICO guidance; conservative data practices; review once there's revenue |
| No independent pen test before launch | Medium | Medium | Automated scans, access matrix, ASVS self-assessment, my review; independent test once there's revenue |
| Holiday period slows everything | High | Medium | Most of Phase B is my work in sessions; your tasks are mostly sign-ups |
| Employment Agencies Act or Workplace Fairness Act questions | Low–Medium | High | Stay a connect-only marketplace that doesn't charge talent or negotiate on anyone's behalf; get advice once there's revenue |
