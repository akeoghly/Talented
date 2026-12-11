# Talented — Product & Technical Plan

> Working name: **Talented**. A marketplace that connects **talent** (actors, models, dancers, musicians, presenters, creators, voice artists, etc.) with **talent agencies**, and lets **companies** (casting directors, brands, production companies, event organisers) post jobs.

---

## 1. Goals

1. Make it easy for talent to be **discovered** by reputable agencies and to **apply** for paid work.
2. Give agencies a fast way to **scout, sign and manage** a roster, and to **submit** their talent to jobs.
3. Give companies a simple way to **post jobs**, receive applications and agency submissions, and **shortlist / book** people.
4. Build trust in an industry known for scams (fake agencies, upfront fees) through **verification** and safe messaging.

## 2. Products & surfaces

| Surface | Tech | Purpose | Notifications |
|---|---|---|---|
| **iOS app** | Native app (see §6) | Full experience for all three user types | Push (APNs), in-app, email |
| **Android app** | Native app (see §6) | Full experience for all three user types | Push (FCM), in-app, email |
| **Mobile web app** | Responsive web (m.talented… or same domain on phones) | A lighter version: browse, apply, check messages, manage profile basics. Constantly nudges users to install the app | Email only (optionally web push later) |
| **Desktop website** | Web | An introductory "dashboard" that showcases the app: what it does, live stats, featured jobs/talent, app store links + QR code, sign-in for light account tasks | n/a |

### 2.1 Feature matrix

| Feature | iOS / Android | Mobile web | Desktop site |
|---|---|---|---|
| Sign up / sign in | ✅ | ✅ | ✅ (sign-in for account/billing only) |
| Talent profile & portfolio editing | ✅ full (camera, video, self-tapes) | ✅ basic (text, photo upload) | ❌ → "Get the app" |
| Browse / search jobs | ✅ | ✅ | ✅ preview of featured jobs |
| Apply to jobs | ✅ | ✅ | ❌ → QR to app |
| Record & upload self-tapes | ✅ in-app recorder | ⚠️ file upload only | ❌ |
| Agency scouting & roster mgmt | ✅ | ⚠️ read-only roster | ❌ |
| Company: post & manage jobs | ✅ | ✅ basic post form | ❌ (possible Phase 3 desktop tools) |
| Messaging | ✅ real-time | ✅ (refresh / polling) | ❌ |
| Push notifications | ✅ | ❌ (email digests) | ❌ |
| Availability calendar / bookings | ✅ | ⚠️ view only | ❌ |
| Subscriptions & billing | ✅ (see §9 on store rules) | ✅ | ✅ account/billing page |
| App store links, QR, marketing content | — | Install banner | ✅ main purpose |

Routing rule: the web server detects device type. **Phones → mobile web app** (with a "Open in the app" smart banner / deep link). **Desktop → intro dashboard.** Shared links (e.g. a job link) open the native app if installed (Universal Links / Android App Links), otherwise the mobile web page, otherwise the desktop job preview.

## 3. User types

| Role | Who | Core needs |
|---|---|---|
| **Talent** | Actors, models, dancers, musicians, voice artists, presenters, influencers, extras | Profile/portfolio, be found by agencies, find & apply for jobs, manage availability, chat |
| **Agency** (multi-user org) | Talent agencies, model agencies, managers | Verified agency page, scout talent, send representation offers, manage roster, submit talent to jobs, team seats |
| **Company** (multi-user org) | Casting directors, brands, production cos., event organisers | Post jobs/castings, review applicants & agency submissions, shortlist, request self-tapes, book |
| **Guardian** | Parent/guardian of a talent aged 13–17 | Approve account, receive copies of messages/offers, approve bookings |
| **Admin** (internal) | Your team | Verification, moderation, reports, support, analytics |

One person can hold multiple roles (e.g. a model who is also a booker at an agency) — use a single **User** account with **memberships** in orgs and an optional talent profile, and a role switcher in the app.

## 4. Core features (MVP)

### 4.1 Talent
- Onboarding: choose categories (acting, modelling, music…), location, age range, union status (e.g. SAG‑AFTRA, Equity), representation status.
- **Profile / portfolio**: headshots, gallery, showreel/video, audio clips, credits/CV, skills (accents, languages, instruments, sports, licences), physical stats (height, sizes, hair/eye colour — each field with a privacy toggle), social links & follower counts, playing age.
- **Discoverability settings**: "Open to agency representation", "Open to direct bookings", visible to: everyone / verified agencies & companies only.
- **Job feed**: personalised by category, location, playing age, union status; filters and saved searches.
- **Apply**: one‑tap apply with profile; answer role-specific questions; attach a self-tape.
- **Self-tape recorder** (native only): record with script/sides on screen, trim, upload.
- **Representation**: receive offers from agencies; accept/decline; once represented, the agency can submit you to jobs.
- **Availability calendar** and "book-out" dates.
- **Application tracker**: Applied → Viewed → Shortlisted → Audition → Booked / Not selected.

### 4.2 Agency
- Agency page (logo, about, divisions, location, licence number), **verification** badge.
- **Talent search / scouting**: filters on every profile field, keyword search, saved searches with alerts ("new dancers in Manchester aged 18–25").
- **Representation offers** with message & terms summary.
- **Roster management**: groups/divisions, internal notes, availability overview, packages (curated sets of talent to send to a client).
- **Submit talent to jobs** (one or many at once) with pitch notes.
- Team members with roles (owner, agent, assistant).

### 4.3 Company
- Company page, verification.
- **Post a job**: project title, type (film, TV, commercial, editorial, event, music video…), one or more **roles** each with description, requirements (age range, gender/identity if relevant to role, skills), dates, location/remote, rate/budget, usage/buyout, union/non-union, application deadline, questions, self-tape request, whether open to **public applications**, **agency submissions**, or both.
- **Applicant review**: card/grid view of applicants & submissions, filter, compare, shortlist, notes, reject in bulk with polite templates.
- **Request self-tapes / call-backs**, schedule audition slots.
- **Book** talent (records the booking; payment is Phase 2).
- Team members.

### 4.4 Shared
- **Messaging**: 1:1 and group threads tied to a job or representation; attachments; read receipts; block/report. Messages to minors are copied to the guardian.
- **Notifications** (§7).
- **Search** for jobs, talent, agencies.
- **Account**: settings, privacy, delete account (required in-app by Apple), data export.

## 5. Trust, safety & compliance (do not skip)

This industry has a lot of fraud, so trust is a product feature, not an afterthought.

- **Verification for agencies and companies** before they can message talent or post jobs: business registration, website/domain email check, licence number where applicable, manual review. Show a ✓ badge.
- **Talent ID verification** (optional, Phase 2) via a provider (e.g. Stripe Identity, Onfido, Persona).
- **Scam protection**: detect and warn on messages asking for upfront fees, gift cards, off-platform payments, or "photoshoot fees"; a clear policy that agencies must not charge joining fees through the platform.
- **Minors**: no under‑13 accounts; 13–17 require guardian consent and guardian-linked account; restricted visibility (verified orgs only); no unsupervised messaging.
- **User-generated content moderation**: automated image/video screening (e.g. AWS Rekognition / Hive) + report queue. Apple and Google require **report, block and content filtering** for UGC apps.
- **Privacy**: per-field visibility, hide exact location (city only), watermark option on portfolio images, prevent screenshots? (not reliably possible — don't promise it).
- **Legal**: GDPR/UK GDPR, CCPA; terms of service; and **talent/employment-agency law** — in many places (e.g. California Talent Agencies Act, New York, UK Conduct of Employment Agencies regulations) only licensed agencies may procure work for a fee and work-seekers often can't be charged fees. Structure the platform as a marketplace/tool, not an agent, and get legal advice for your launch country before deciding on monetisation.

## 6. Technology choices

### 6.1 Native mobile apps — recommendation: **React Native with Expo**

"Not web based" rules out wrapping a website (Cordova/Capacitor/WebView). The real options:

| Option | Pros | Cons |
|---|---|---|
| **React Native + Expo** (recommended) | Renders real native UI; one codebase for iOS + Android; TypeScript shared with the web app and backend; excellent push (expo-notifications), camera, video, deep links; over-the-air updates; EAS cloud builds (no Mac needed for most work) | Very custom video/camera features may need native modules |
| Flutter | Native-compiled, beautiful UI, one codebase | Dart can't be shared with the web/back end; web output weaker for SEO |
| Fully native (Swift/SwiftUI + Kotlin/Compose) | Best possible platform feel & performance | Two codebases, ~1.7–2× the cost and time |

React Native gives you true native apps while letting one small team also build the mobile web app and back end in TypeScript.

### 6.2 Web (mobile web app + desktop intro site) — **Next.js**
- One Next.js app serves both: `/(desktop)` intro dashboard and `/(mobile)` app routes, chosen by user-agent + screen width.
- Server-side rendered job and profile pages → good **SEO** (job posts can rank on Google, and use `JobPosting` structured data for Google Jobs).
- Smart App Banners (iOS) and install prompts; `apple-app-site-association` and `assetlinks.json` for deep links.

### 6.3 Backend
| Concern | Choice (recommended) | Alternatives |
|---|---|---|
| API | Node.js + TypeScript (NestJS or Fastify), REST + OpenAPI; typed client shared by apps | GraphQL; Supabase for a faster start |
| Database | PostgreSQL (AWS RDS / Neon / Supabase) | — |
| ORM | Prisma or Drizzle | — |
| Auth | Clerk / Auth0 / Supabase Auth: email + **Sign in with Apple** + Google; MFA for org admins | Cognito |
| Media storage | S3 + CloudFront, signed upload URLs | Cloudflare R2 |
| Video | Mux (upload, transcode, adaptive streaming, thumbnails) | AWS MediaConvert |
| Image processing | On-the-fly resizing (CloudFront + Lambda, or imgix/Cloudinary) | — |
| Search | Postgres full-text + PostGIS at launch → **Typesense / Meilisearch** or OpenSearch when filters grow | Algolia |
| Real-time chat | WebSockets (Socket.IO) on the API, or a managed service (Stream Chat, Sendbird) to ship faster | Ably/Pusher |
| Push | Expo Push Service (wraps APNs + FCM) | Direct APNs/FCM, OneSignal |
| Email | Postmark or AWS SES | Resend |
| Background jobs | BullMQ (Redis) or SQS | — |
| Payments | Stripe (subscriptions, invoices; Stripe Connect in Phase 2 for paying talent) | — |
| Moderation | AWS Rekognition / Hive | — |
| Analytics & errors | PostHog / Amplitude; Sentry | Firebase Analytics, Crashlytics |
| Hosting | AWS (ECS/Fargate) or Render/Fly.io to start; Vercel for Next.js | GCP |
| CI/CD | GitHub Actions + Expo EAS Build/Submit | Codemagic, Bitrise |

### 6.4 Repository layout (monorepo, pnpm + Turborepo)

```
talented/
├── apps/
│   ├── mobile/          # Expo / React Native app (iOS + Android)
│   ├── web/             # Next.js: mobile web app + desktop intro site
│   └── admin/           # Internal admin & moderation console (Phase 1.5)
├── services/
│   └── api/             # Backend API + workers
├── packages/
│   ├── shared/          # Types, zod validation schemas, constants
│   ├── api-client/      # Generated typed API client (from OpenAPI)
│   └── design-tokens/   # Colours, typography, spacing shared by app & web
├── docs/
└── infra/               # IaC (Terraform / SST / CDK)
```

## 7. Notifications

| Event | Push (apps) | In-app | Email (and mobile-web users) |
|---|---|---|---|
| New job matches saved search / profile | ✅ (batched) | ✅ | Daily/weekly digest |
| Application status changed | ✅ | ✅ | ✅ |
| Shortlisted / self-tape request / audition invite | ✅ high priority | ✅ | ✅ |
| Booking confirmed | ✅ | ✅ | ✅ |
| New message | ✅ | ✅ badge | If unread after 15 min |
| Representation offer received / accepted | ✅ | ✅ | ✅ |
| Agency: new talent matches scouting search | ✅ | ✅ | Digest |
| Company: new applicants / submissions | ✅ (batched hourly) | ✅ | Digest |
| Job deadline approaching (company / talent with draft) | ✅ | ✅ | ✅ |

- Users control each category; quiet hours; per-device tokens stored server-side.
- Ask for push permission **after** a moment of value (e.g. after first application: "Want to know when they reply?"), not on first launch — much higher opt-in.
- The mobile web app's main reason to install the app is notifications; say so in the install banner ("Get notified the moment you're shortlisted").

## 8. Data model (first draft)

```
User (id, email, phone, name, dob, roles[], guardian_id?, created_at)
Device (user_id, platform, push_token, last_seen)

TalentProfile (user_id, stage_name, categories[], bio, location(geo), playing_age_min/max,
               union_memberships[], physical attrs (jsonb + visibility), skills[], languages[],
               open_to_representation, open_to_direct, visibility)
MediaAsset (owner_id, type[photo|video|audio|doc], url, mux_id, order, moderation_status)
Credit (talent_id, title, role, production, year)

Organization (id, type[agency|company], name, logo, about, location, website,
              licence_no, verification_status)
Membership (org_id, user_id, role[owner|admin|member])
Representation (agency_id, talent_id, status[offered|active|ended], division, started_at)

Job (id, company_id, title, project_type, description, location, remote, start/end dates,
     deadline, union_status, accepts_public, accepts_agency, status[draft|open|closed])
JobRole (job_id, name, description, requirements(jsonb), rate, usage, questions[])
Application (role_id, talent_id, source[direct|agency], agency_id?, status, answers,
             self_tape_asset_id?, notes)
Shortlist / ShortlistItem
Booking (role_id, talent_id, dates, fee, status)

SavedSearch (owner_id, kind[job|talent], filters, alert_frequency)
Conversation (id, context[job|representation|direct], context_id)
ConversationParticipant / Message (conversation_id, sender_id, body, attachments, flagged)
Notification (user_id, type, payload, read_at)
Report (reporter_id, target_type, target_id, reason, status)
Subscription (org_id|user_id, plan, stripe_id, status)
AuditLog
```

## 9. Monetisation options

| Model | Who pays | Notes |
|---|---|---|
| **Org subscriptions** (recommended core) | Agencies & companies | Tiers by seats, active job posts, advanced search, packages. Sell via web/Stripe — B2B/"reader"-style services and purchases made outside the app are generally allowed by Apple; confirm current rules. |
| Pay-per-job-post / featured jobs | Companies | Simple for occasional posters |
| Talent premium | Talent | Extra media slots, profile boost, analytics ("who viewed me"). **Must use in‑app purchase** (Apple IAP / Google Play Billing) when sold in the apps (15–30% fee) — consider RevenueCat. Check local fee rules for work-seekers (§5). |
| Booking/payment fee | Company (Phase 2) | Stripe Connect: company pays through platform, talent/agency paid out, small fee. Real-world services are exempt from IAP. |

Recommendation: keep it **free for talent** at launch (supply side and legal safety), charge **companies and agencies**.

## 10. App store requirements checklist

- Sign in with Apple (required if you offer Google/other social login on iOS).
- In-app **account deletion**.
- UGC: report, block, moderation, published terms and contact info.
- Privacy "nutrition labels" (App Store) and Data Safety form (Google Play); App Tracking Transparency if you track across apps.
- Age rating (likely 12+/Teen given UGC and messaging).
- Push permission purpose strings; camera, microphone and photo library usage strings.
- Test accounts for App Review with demo data for each role.
- Apple Developer Program ($99/yr), Google Play Console ($25 once); register as an **organisation** (needs a D‑U‑N‑S number) so the store listing shows your company.

## 11. Key screens (mobile apps)

**Talent tabs:** Home (job feed) · Search · Applications · Messages · Profile
**Agency tabs:** Scout · Roster · Jobs (to submit to) · Messages · Agency
**Company tabs:** My Jobs · Applicants · Post (+) · Messages · Company

Critical flows to prototype first:
1. Talent onboarding → profile 60% complete in < 5 minutes (photos from camera roll, categories, location).
2. Company posts a job with one role in < 3 minutes.
3. Talent sees job → applies with one tap → gets push when shortlisted.
4. Agency runs a scouting search → sends representation offer → talent accepts.
5. Agency submits 5 roster members to a role in one action.

## 12. Desktop intro site ("dashboard")

Sections:
1. **Hero**: value proposition per audience (tabs: "I'm talent / I'm an agency / I'm hiring"), App Store + Google Play badges, **QR code** that deep-links to the correct store.
2. **Live dashboard tiles**: open jobs this week, verified agencies, talent signed up, jobs by category/city (aggregated, no personal data).
3. **Featured jobs** (public previews from companies who opted in) — click → "Apply in the app" with QR.
4. **How it works** for each audience, with phone mock-ups / short screen recordings.
5. **Trust & safety** section (verification, no-fee policy, minors' protection).
6. Pricing for agencies/companies, FAQ, blog/press, contact.
7. Sign-in → lightweight account page (billing, team seats, verification documents, data export).

## 13. Roadmap

| Phase | Duration (indicative) | Scope |
|---|---|---|
| **0. Discovery & design** | 3–5 weeks | Interviews with ~5 talent, ~5 agencies, ~5 casting/brand people; pick launch city/country & categories; brand; clickable Figma prototype of the 5 critical flows; legal review |
| **1. MVP** | 4–6 months | Native apps (all 3 roles), API, auth, profiles & media, job posting & applications, agency representation & submissions, messaging, push + email, verification & reporting, admin console, mobile web (browse, apply, messages, profile basics), desktop intro site |
| **Beta** | 4–6 weeks | TestFlight + Google Play closed testing in one city; seed with partner agencies and a few companies; fix & tune |
| **Launch** | — | Store release; desktop site live; marketing |
| **2. Growth** | +3–4 months | Self-tape recorder with sides, audition scheduling, bookings & payments (Stripe Connect), ID verification, packages, recommendations ("talent like this"), web push, analytics for orgs |
| **3. Scale** | ongoing | AI-assisted matching & tagging, multi-country/currencies/languages, desktop tools for heavy agency/casting users, integrations (calendar, existing casting platforms), referral programme |

**Indicative MVP team:** 1 product designer, 2 React Native engineers, 1–2 back-end engineers, 1 web (Next.js) engineer (can overlap with RN), 1 QA (part-time), 1 product manager/founder, part-time legal & trust-and-safety ops.

## 14. Success metrics

- Talent: profile completion rate, applications per active talent, % shortlisted.
- Agencies: searches → offers → signed talent; submissions per job.
- Companies: time to first qualified applicant, applicants per job, jobs filled (bookings).
- Platform: D7/D30 retention, push opt-in rate, mobile-web → app install conversion, reports per 1k messages, verified org %.

## 15. Open questions (decide in Phase 0)

1. **Launch market**: which country/city first? (drives legal, union fields, currency.)
2. **Talent categories** at launch — all creative talent, or focus (e.g. actors + models) first?
3. Is it fine for talent to apply directly to companies, or should some jobs be **agency-only**?
4. Will the platform handle **payments** for bookings, or only connect people?
5. Monetisation preference (§9) and whether talent stay free.
6. Brand name/domain — is "Talented" final?
7. Build in-house or with an agency; budget and target launch date.

## 16. Next steps

1. Answer the open questions above.
2. Run discovery interviews and build the Figma prototype of the 5 critical flows.
3. Set up the monorepo skeleton (Expo app, Next.js web, API, shared packages), CI, and Expo EAS builds.
4. Register Apple Developer & Google Play organisation accounts, domain, and company D‑U‑N‑S number (these take time).
5. Start Phase 1 with auth + talent profiles + job posting as the first vertical slice.
