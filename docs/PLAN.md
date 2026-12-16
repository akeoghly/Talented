# Talented: Product & Technical Plan

> **talented** is a product of **Maak** (a UK company), launching in Singapore at **talented.sg**.
>
> A mobile marketplace in **Singapore** that connects **advertising talent** (actors, models, voice artists, presenters, emcees, brand ambassadors, KOLs/influencers, extras) with **talent agencies**, and lets **companies** (creative agencies, production houses, casting directors, brands) post jobs. Further talent categories (film/TV, music, events, sports) are added later.

---

## 0. Decisions so far

| # | Question | Decision |
|---|---|---|
| 1 | Launch market | **Singapore** (SGD, English-first, Singapore law) |
| 2 | Talent categories | **Advertising** first; the data model treats categories as configurable so more can be added without a rebuild |
| 3 | Direct applications vs agency-only | **Recommended: the job poster chooses per role, default "open to all", with agency protection** (see §4.5) |
| 4 | Payments | **Connect only.** No money moves through the platform. Bookings are recorded (fee, dates, usage) but paid off-platform |
| 5 | Name | **talented**, a product of **Maak** (UK company); domain **talented.sg** |
| 6 | Brand colour | **Royal Violet** `#6236E8` with a coral accent (§12) |
| 7 | Minimum age | **18+ only at launch.** No child or teen talent, no guardian accounts for now |
| 8 | Build | **You plus Claude**, with no cash budget beyond unavoidable store and domain fees; hosting on free tiers in Singapore ([ROADMAP.md](ROADMAP.md)) |
| 9 | Design partners | **Yes:** agencies/casting contacts are available for interviews and beta |
| 10 | UI | Designed before coding: [UI design canvas](https://claude.ai/artifact/EojU4EuUYVHispV2uQDxvg), with a copy of the screens in [`design/screens/`](design/screens/) |
| 11 | Who can post castings | **Companies and agencies.** Agencies post when a client briefs them directly (§4.2) |
| 12 | Monetisation | Talent free; agencies and companies pay for volume and pro tools after a free early-access period (§9) |
| 13 | Launch | **January 2027** (target Tue 26 Jan), soft launch with design partners ([ROADMAP.md](ROADMAP.md)) |
| 14 | DPO, verification and moderation | **The owner**, with Claude building the tools and drafting the documents |
| 15 | Singpass / Myinfo | **After launch** |

## 1. Goals

1. Talent: be **discovered** by reputable agencies and **apply** for paid advertising work in a few taps.
2. Agencies: **scout, sign and manage** a roster, and **submit** talent to jobs quickly.
3. Companies: **post a casting** in minutes, get relevant applicants and agency submissions, **shortlist and book**.
4. **Trust**: verified organisations, no-fee policy for talent, safe messaging.
5. **Replace the WhatsApp/Telegram casting groups** that much of Singapore's freelance advertising casting runs on today. That's the real competitor: a casting call reposted into chat groups, no structure, no privacy, no tracking. The app must be faster than forwarding a message.

## 2. Products & surfaces

| Surface | Tech | Purpose | Notifications |
|---|---|---|---|
| **iOS app** | React Native + Expo (native, not web-based; see §6) | Full experience for all user types | Push (APNs), in-app, email |
| **Android app** | Same codebase | Full experience for all user types | Push (FCM), in-app, email |
| **Mobile web app** | Next.js, phone layout | Lighter version: browse & apply to jobs, messages, profile basics. Constantly encourages installing the app | Email (optional WhatsApp alerts in Phase 2) |
| **Desktop website** | Next.js | Introductory "dashboard" that showcases the app: live stats, featured castings, app store links + QR code, pricing for agencies/companies, sign-in for billing and verification | n/a |

### 2.1 Feature matrix

| Feature | iOS / Android | Mobile web | Desktop site |
|---|---|---|---|
| Sign up / sign in (incl. Singpass) | ✅ | ✅ | ✅ (account, billing, verification only) |
| Talent profile & portfolio editing | ✅ full (camera, video, comp card) | ✅ basic (text, photo upload) | ❌ → "Get the app" |
| Browse / search jobs | ✅ | ✅ | ✅ featured castings preview |
| Apply to jobs | ✅ | ✅ | ❌ → QR to app |
| Record & upload self-tapes | ✅ in-app recorder | ⚠️ file upload only | ❌ |
| Agency scouting & roster management | ✅ | ⚠️ read-only roster | ❌ |
| Company: post & manage jobs | ✅ | ✅ basic post form | ❌ (desktop tools possible in Phase 3) |
| Messaging | ✅ real-time | ✅ (refresh) | ❌ |
| Push notifications | ✅ | ❌ (email digests) | ❌ |
| Availability calendar & bookings | ✅ | ⚠️ view only | ❌ |
| Org subscriptions & billing | Read-only status | ✅ | ✅ |
| Share casting to WhatsApp / Telegram / IG | ✅ native share sheet | ✅ | ✅ |
| App store badges, QR, marketing | — | Install banner | ✅ main purpose |

**Routing:** the web server detects device type. **Phones → mobile web app** (with a smart "Open in app" banner). **Desktop → intro dashboard.** Shared casting links open the native app if installed (Universal Links / Android App Links), otherwise the mobile web page, otherwise the desktop preview. Shared links render a rich preview card in WhatsApp/Telegram (Open Graph tags) so jobs spread well in chat groups and bring people into the app.

## 3. User types

| Role | Who (Singapore advertising) | Core needs |
|---|---|---|
| **Talent** | Commercial actors, models (fashion, commercial, parts/hands), voice-over artists, presenters/emcees, brand ambassadors & roadshow promoters, KOLs/influencers, extras | Profile & comp card, be found by agencies, find & apply for castings, manage availability, chat |
| **Agency** (multi-user org) | Talent and model agencies, KOL management agencies | Verified agency page, scouting, representation offers, roster, submit talent, team seats |
| **Company** (multi-user org) | Creative/ad agencies, production houses, casting directors, brands' marketing teams, event & activation agencies | Post castings, review applicants & submissions, shortlist, request self-tapes, record bookings |
| ~~Guardian~~ | Deferred: launch is 18+ only | Add later if child talent is introduced (guardian-managed profiles) |
| **Admin** (internal) | Your team | Verification, moderation, reports, support, analytics |

One person can have several roles (e.g. a model who is also a booker at an agency): one **User** account with **memberships** in orgs, an optional talent profile, and a role switcher in the app.

## 4. Core features (MVP)

### 4.1 Talent
- **Onboarding**: categories (acting, modelling, voice, hosting, ambassador, KOL, extra), location (region of Singapore, not exact address), age range, **work eligibility** (Singapore Citizen / PR / holds a valid work pass / needs a pass), representation status.
- **Profile / portfolio / comp card**: headshots, full-length shots, gallery, showreel, voice reel (audio), past campaigns (brand, medium, year), skills (driving licence class, swimming, dancing, sports, instruments), **languages and dialects** (English, Mandarin, Malay, Tamil, Hokkien, Cantonese, Teochew, others) with level, measurements & sizes (height, dress/shirt, shoe, bust/chest-waist-hips; each field with a visibility toggle), hair & eye colour, tattoos/piercings, social handles & follower counts (for KOL jobs), playing age.
- **Auto-generated comp card** (PDF/image) that agencies and talent can share.
- **Discoverability**: "Open to agency representation", "Open to direct jobs", visible to everyone vs **verified organisations only**.
- **Job feed**: personalised by category, playing age, languages, location; filters; saved searches.
- **Apply**: one tap with profile; answer role questions; attach a self-tape or photos.
- **Self-tape recorder** (native only): script on screen, multiple takes, trim, upload.
- **Representation**: receive and accept agency offers.
- **Availability calendar** and book-out dates.
- **Application tracker**: Applied → Viewed → Shortlisted → Callback / Fitting → Booked / Not selected (talent always gets an outcome; "ghosting" is a top complaint in the industry).

### 4.2 Agency
- Agency page with logo, about, divisions (commercial, fashion, kids, KOL), **UEN** and verification badge (§5).
- **Scouting search** on every profile field (including languages, playing age, work eligibility), keyword search, saved searches with alerts.
- **Representation offers** (message + key terms summary; the contract itself is signed off-platform).
- **Roster management**: divisions, a week-at-a-glance availability strip per talent (booked / on hold / free / not set), one-tap "nudge" for talent whose calendars are out of date, private agent notes, and each talent's live castings in one place.
- **Packages**: curated sets of talent sent to a client as a link that opens in any browser with no account. The agency chooses what's shown (photos, sizes, reels, rates); talent contact details are never shown; the link expires and the agency sees when it's opened.
- **Submit talent to a role** (one or many at once) with pitch notes and quoted fee.
- **Post castings for clients** (when a company briefs the agency directly). Same posting flow as companies, plus:
  - **Client name**, shown or hidden ("a skincare brand"), and client category for exclusivity.
  - **Who can apply**: *our roster only* (private), *our roster and freelancers* (default), or *everyone, including other agencies*.
  - **Agency commission** stated up front and shown to talent next to the fee.
  - A freelancer booked through an agency's posting is managed by that agency **for that job only**; it does not create a representation.
  - Talent from another agency are submitted by their own agency; any split between agencies is agreed off-platform.
  - Casting cards show "Posted by [agency] for [client or category]" so talent always know who they're dealing with.
- Team members (owner, agent/booker, assistant).

### 4.3 Company (posting jobs)
Job posting is built around how advertising castings actually work:

- **Job**: project name (can be confidential: "a major bank"), **client brand category** (bank, telco, F&B…), **medium/media**: TVC, digital/social video, print, OOH, e-commerce/lookbook, radio, events/roadshow, KOL campaign.
- **Roles** (one or many per job): description, appearance & skill requirements, languages, playing age, number needed.
- **Dates**: casting/audition date, callback, **fitting**, shoot/event date(s), application deadline.
- **Fee & usage**: fee in **SGD** (per day / per project / range / "to be negotiated"), **usage terms** (media, **territory**: SG / SEA / Asia / global, **duration** e.g. 6 months / 1 year, **category exclusivity**), overtime, fitting fee, expected payment terms (e.g. 30/60 days, a recurring talent pain point).
- **Who can apply**: open to all / agency submissions only / direct only (§4.5).
- **Requests**: self-tape instructions, photo requests, screening questions.
- **Applicant review**: grid of photos (casting is visual), filters, compare side by side, shortlist, notes shared with the team, share a shortlist link with the client for approval, polite bulk "not selected" messages.
- **Book**: record the booking (role, talent, dates, fee, usage); both sides confirm → generates a **booking confirmation** PDF. No payment in-app.
- Team members.

### 4.4 Shared
- **Messaging** in threads tied to a casting, representation or package; attachments; read receipts; block/report. Users must be 18+ at launch (date of birth at sign-up, confirmed by Singpass where used).
  - **Status changes appear in the thread** (applied, shortlisted, booked), and invites are **action cards** (confirm a callback, suggest another time); the exact address is only shared once the talent confirms.
  - **A represented talent's agency is in the conversation**, and a banner says so.
  - **Messages asking talent for money** (portfolio fees, deposits, off-platform payment) are held back with an explanation and a report option.
  - The agency inbox filters by *needs reply*, *clients* and *talent*, and each thread shows which talent it's about.
- **Notifications** (§7).
- **Search** for jobs, talent, agencies.
- **Account**: settings, privacy, in-app account deletion (required by Apple), data export (PDPA access request).
- Bilingual-ready UI (English at launch; i18n built in for Chinese, Malay, Tamil later).

### 4.5 Recommendation: direct applications vs agency-only

**Let the job poster choose per role, defaulting to "open to all", and protect agencies when their talent applies directly.**

Why:
- Singapore's advertising scene has both many agency-represented talent and many freelancers. Agency-only would cut out most of the supply at launch; direct-only would drive agencies away.
- Companies already work both ways: big TVCs go through agencies and casting directors, while e-commerce shoots, events and KOL jobs often hire freelancers directly.

How:
1. **Per-role setting**: *Open to all* (default) · *Agency submissions only* · *Direct applications only*.
2. **Agency protection**: if a represented talent applies directly, the application is **automatically linked to their agency**. The agency is notified, shown on the application, and handles fee and booking. Agencies can set per-talent rules: "may apply directly, CC me" (default), "must go through me" (talent sees "Ask your agent to submit you"), or "freelance outside of my divisions" (e.g. represented for fashion, freelance for events).
3. **Representation is shown to companies**, so they know who to negotiate with.
4. **No commission tracking or splits** in the product (consistent with "connect only"); the platform only records who represents whom.

This makes agencies want to join (they get notified and credited, not bypassed), which matters most early: agencies bring their whole roster.

## 5. Trust, safety & compliance (Singapore)

Trust is a feature, not an afterthought: talent scams (fake agencies, "portfolio shoot" fees, fake KOL jobs) are a known problem.

### 5.1 Verification
- **Organisations**: require a **UEN** and check it against ACRA business records. Where possible, use **Myinfo Business** (via Corppass) to pull verified company details. Also check website/domain email, and an **MOM employment agency licence number** where the agency holds one. Manual review before an org can message talent or post jobs → ✓ badge.
- **Talent (optional, Phase 1.5)**: **Sign in with Singpass / Myinfo** for verified name and age. This avoids collecting NRIC numbers yourself, which the PDPC's guidelines discourage. Singpass integration needs onboarding with GovTech as a registered business; confirm current requirements and any fees.

### 5.2 Safety
- **No-fee policy**: organisations may not charge talent to join, be listed or apply. Messages mentioning upfront fees, "portfolio shoot" payments, deposits or off-platform payment trigger warnings and review.
- **Age**: **18+ only at launch.** Age gate at sign-up; Singpass/Myinfo confirms age when used. Child talent is common in ads, so a later phase may add guardian-managed profiles (guardian as account holder, messages and bookings through them); check MOM rules on children and young persons first. Ask your lawyer whether 18–20-year-olds need anything extra for contracts, since the age of majority in Singapore is 21.
- **UGC moderation**: automated image/video screening plus a human report queue. Apple and Google require **report, block and content filtering** for apps with user content.
- **Privacy controls**: per-field visibility, region not address, optional watermark on portfolio images.

### 5.3 Laws to review with a Singapore lawyer before launch
- **PDPA (Personal Data Protection Act)**: consent and purpose notices, appoint a **Data Protection Officer**, data-breach notification to the PDPC (within 3 calendar days of assessing a notifiable breach), retention limits, Do Not Call rules for SMS/WhatsApp marketing.
- **Employment Agencies Act** (MOM): whether any platform feature counts as employment-agency work needing a licence. Staying a pure marketplace/tool that doesn't negotiate or place on anyone's behalf and doesn't charge talent should keep risk low; confirm with a lawyer.
- **Fair employment**: castings often specify race, gender or age for authentic portrayal. TAFEP guidelines and the **Workplace Fairness Act** (passed January 2025) restrict discriminatory job ads, with exceptions for genuine requirements. Ask whether advertising castings (often freelance contracts, not employment) are covered and how to word requirements. Product idea: appearance requirements are a separate, structured field with a "required for the role portrayal" note, not free text in the title.
- **Work passes**: foreigners need a valid pass to work in Singapore; the **work eligibility** field lets companies filter. The platform doesn't check passes.
- **Advertising**: ASAS (Advertising Standards Authority of Singapore) guidelines on influencer disclosure, for KOL jobs. Mostly the brand's responsibility; worth a tip in the job form.
- **GST**: register once taxable turnover exceeds S$1m; then charge 9% GST on subscriptions.

## 6. Technology choices

### 6.1 Native mobile apps: **React Native with Expo**
"Not web based" rules out wrapping a website (Cordova/Capacitor/WebView). React Native renders real native UI from one codebase for iOS and Android, and its TypeScript is shared with the web app and back end. Expo provides push notifications, camera/video, deep links, over-the-air updates and cloud builds (EAS). Fully native (Swift + Kotlin) would cost about twice as much; Flutter is a fine alternative but can't share code with the web.

iOS has an unusually large share of smartphones in Singapore, but Android is still a large part of the market, so **both platforms launch together**.

### 6.2 Web: **Next.js**
- One app serves the **desktop intro dashboard** and the **mobile web app**, chosen by device.
- Server-side rendered casting pages → SEO and `JobPosting` structured data for Google Jobs; Open Graph previews for WhatsApp/Telegram sharing.
- Smart App Banner; `apple-app-site-association` and `assetlinks.json` for deep links.

### 6.3 Backend
| Concern | Recommended | Notes |
|---|---|---|
| Hosting region | **AWS ap-southeast-1 (Singapore)** | Low latency; data stays local (PDPA doesn't require this, but simplifies transfer obligations and reassures customers) |
| API | Node.js + TypeScript (NestJS or Fastify), REST + OpenAPI, typed client shared with apps | |
| Database | PostgreSQL (RDS) + PostGIS | |
| ORM | Prisma or Drizzle | |
| Auth | Clerk / Auth0 / Cognito: email, phone OTP, **Sign in with Apple**, Google; **Singpass** (Phase 1.5) | Apple requires Sign in with Apple if other social logins are offered |
| Media | S3 + CloudFront (Singapore edge), signed uploads; image resizing on the fly | |
| Video | Mux (has an Asia-Pacific presence) or AWS MediaConvert | Self-tapes, showreels |
| Search | Postgres full-text at launch → Typesense/Meilisearch as filters grow | |
| Chat | Managed (Stream Chat / Sendbird) to ship faster, or WebSockets on the API | |
| Push | Expo Push Service (APNs + FCM) | |
| Email | AWS SES or Postmark | |
| WhatsApp alerts (Phase 2) | WhatsApp Business Platform via a BSP (e.g. Twilio, 360dialog) | Per-message fees; great for mobile-web users with no push |
| Background jobs | BullMQ (Redis) or SQS | |
| Subscriptions billing | Stripe (supports SGD, cards, PayNow) | Only for org subscriptions; no talent payments |
| Moderation | AWS Rekognition / Hive | |
| Analytics & errors | PostHog; Sentry | |
| CI/CD | GitHub Actions + Expo EAS Build/Submit | |

### 6.4 Repository layout (pnpm + Turborepo monorepo)
```
talented/
├── apps/
│   ├── mobile/          # Expo / React Native app (iOS + Android)
│   ├── web/             # Next.js: mobile web app + desktop intro site
│   └── admin/           # Internal admin, verification & moderation console
├── services/
│   └── api/             # Backend API + background workers
├── packages/
│   ├── shared/          # Types, zod schemas, constants (categories, media types, languages)
│   ├── api-client/      # Generated typed client
│   └── design-tokens/   # Brand colours, type, spacing → RN theme + CSS variables
├── docs/
└── infra/               # Infrastructure as code (Terraform / SST / CDK)
```

## 7. Notifications

| Event | Push (apps) | In-app | Email / mobile web |
|---|---|---|---|
| New casting matching profile or saved search | ✅ (batched) | ✅ | Daily digest |
| Application viewed / status changed | ✅ | ✅ | ✅ |
| Shortlisted, callback, fitting, self-tape request | ✅ high priority | ✅ | ✅ (+ WhatsApp in Phase 2) |
| Booking confirmed | ✅ | ✅ | ✅ |
| New message | ✅ | ✅ badge | If unread after 15 min |
| Representation offer / accepted | ✅ | ✅ | ✅ |
| Agency: your talent applied directly | ✅ | ✅ | Digest |
| Agency: new talent matches scouting search | ✅ | ✅ | Digest |
| Company: new applicants / submissions | ✅ (batched hourly) | ✅ | Digest |
| Deadline approaching | ✅ | ✅ | ✅ |

- Per-category controls; quiet hours (default 10pm–8am SGT, except bookings within 24h).
- Ask for push permission **after a moment of value** (e.g. after the first application: "Want to know the moment you're shortlisted?"), not on first launch.
- The mobile web install banner sells notifications: castings fill fast, so the app tells you first.

## 8. Data model (first draft)

```
User (id, email, phone, name, dob, singpass_verified, created_at)
Device (user_id, platform, push_token, last_seen)

Category (id, slug, name, parent_id, active)   -- configurable: advertising first, more later
TalentProfile (user_id, stage_name, categories[], bio, region, playing_age_min/max,
               work_eligibility[citizen|pr|work_pass|needs_pass], languages[{lang, level}],
               attributes jsonb (+ per-field visibility), skills[], social_handles[{platform, handle, followers}],
               open_to_representation, open_to_direct, visibility)
MediaAsset (owner_id, type[photo|video|audio|doc], url, mux_id, sort, moderation_status)
PastCampaign (talent_id, brand, medium, year, role)

Organization (id, type[agency|company], name, logo, about, uen, ea_licence_no?, website,
              verification_status, verified_at)
Membership (org_id, user_id, role[owner|admin|member])
Representation (agency_id, talent_id, status[offered|active|ended], divisions[],
                direct_apply_rule[cc_agency|via_agency_only|freelance_outside_divisions])
Package (agency_id, name, share_token) / PackageItem

Job (id, posted_by_org_id, poster_type[company|agency], client_name?, client_hidden,
     agency_commission_pct?, title, client_category, media[], description,
     location, casting_date, callback_date, fitting_date, shoot_dates[], deadline,
     usage {media[], territory[], duration, exclusivity}, payment_terms, status)
JobRole (job_id, name, description, requirements jsonb, languages[], playing_age,
         fee_type, fee_min, fee_max, currency=SGD, headcount,
         application_mode[open|agency_only|direct_only|roster_only|roster_and_freelancers],
         questions[], self_tape_instructions)
Application (role_id, talent_id, source[direct|agency], agency_id?, status, answers,
             media_ids[], quoted_fee, notes)
Shortlist / ShortlistItem / ShortlistShareLink
Booking (role_id, talent_id, agency_id?, dates, agreed_fee, usage, confirmed_by_company_at,
         confirmed_by_talent_or_agency_at, confirmation_pdf)

SavedSearch (owner_id, kind[job|talent], filters, alert_frequency)
Conversation (id, context[job|representation|direct], context_id) / Participant / Message
Notification (user_id, type, payload, read_at)
Report (reporter_id, target_type, target_id, reason, status)
Subscription (org_id, plan, stripe_id, status)
ConsentRecord (user_id, purpose, version, given_at)   -- PDPA
AuditLog
```

## 9. Monetisation

### 9.1 Principles
1. **Talent never pay to apply or to be seen.** This keeps the no-fee promise simple, keeps the supply side growing, and avoids employment-agency fee questions.
2. **Charge the businesses that make money from a booking:** agencies and companies. They buy on the web, by card or PayNow via Stripe, and can expense it.
3. **Charge for volume and pro tools, not for the basics.** A company's first casting and all its applicants are free; an agency can always submit its roster.
4. **No pay-to-rank.** Paying never moves talent up an applicant list. Companies must trust that the shortlist is the best fit, or the product stops working.
5. **Free until it works.** Design partners and early users are free during the beta. Start charging once a typical casting reliably gets enough relevant applicants (set the target with design partners, e.g. 10+ fitting applicants within 72 hours).

### 9.2 Plans (starting hypotheses: test prices with design partners)

| Plan | Who | Includes | Price to test |
|---|---|---|---|
| **Free** | Companies | 1 open casting at a time, up to 2 roles, full applicant review | Free |
| **Per casting** | Occasional posters (brands, SMEs) | One more open casting, all features for that casting | S$[49–99] each |
| **Studio** | Casting directors, production houses, creative agencies | Unlimited castings, 3 seats, client approval links, saved talent lists, search and invite talent | S$[149–249]/month |
| **Agency Starter** | Agencies | Roster up to 15, submit to castings, 1 posted casting at a time, 1 seat | Free |
| **Agency Pro** | Agencies | Unlimited roster, **scouting search and alerts**, unlimited posted castings, packages, 3 seats | S$[99–199]/month |
| **Agency Team** | Larger agencies | More seats, divisions, reporting | S$[299+]/month |
| **Featured casting** (add-on) | Anyone posting | Pinned in the feed and a push to closely matching talent | S$[29–49] per casting |

Prices in [brackets] are placeholders to validate in interviews, not research. Offer about two months free on yearly billing.

**What each side pays for.** Scouting (finding new faces) and posting client castings are what agencies value most, so they sit in Agency Pro. For companies, the paid hooks are volume, team seats and client approval links.

### 9.3 Later options
- **Talent Plus (optional, after launch)**: extra photo and video slots, profile insights, self-tape tools. It never improves ranking. Must use Apple/Google in-app purchase (15% for small developers on yearly revenue under US$1M, otherwise up to 30%). Check with your lawyer that a talent subscription doesn't count as a job-seeker fee.
- **Bookings and payments (Phase 3)**: if users ask for it, handle payment through the platform (Stripe Connect, PayNow) and take a small booking fee (e.g. 5–10%). Talent are often paid 60–90 days after a shoot, so **faster payouts** ("get paid in 7 days for a small fee") could become a strong paid feature.
- **Regional expansion**: Singapore is a small market, so most long-term revenue growth comes from adding Malaysia and other SEA markets (usage territories are already in the data model).

### 9.4 Not recommended
Display ads (cheapens the product and leaks attention to competitors), selling or sharing user data (PDPA and trust), charging talent to apply, and paid ranking.

### 9.5 Where people pay
Subscriptions and per-casting purchases are sold on the **website** via Stripe in SGD. The apps show plan status and limits, with no purchase buttons or links, which is how many business apps handle App Store rules; re-check Apple guideline 3.1 and Google Play billing policy before launch. Only a talent subscription, if added, goes through in-app purchase (RevenueCat makes this simpler). GST (9%) applies once you're GST-registered.

## 10. App store checklist
- Apple Developer Program (US$99/yr) and Google Play Console (US$25 once), registered as your **Singapore company** (Pte Ltd with ACRA; a D‑U‑N‑S number is needed and free via Apple).
- In-app account deletion. Sign in with Apple is only needed if we add third-party sign-in such as Google; email codes alone don't require it.
- UGC: report, block, moderation, terms, contact details.
- App Store privacy labels and Google Play Data Safety form, consistent with your PDPA notice.
- Age rating (likely 17+/Mature given 18+ users, UGC and messaging); 18+ age gate.
- Camera, microphone, photo library and push permission explanations.
- Demo accounts for App Review for each role, with seeded data.

## 11. Key screens & flows

**Talent tabs:** Castings · Search · Applied · Messages · Profile
**Agency tabs:** Scout · Roster · Castings (to submit to) · Messages · Agency
**Company tabs:** My Jobs · Applicants · Post (+) · Messages · Company

Flows to prototype first:
1. Talent onboarding → comp-card-ready profile in under 5 minutes.
2. Company posts a TVC casting with 2 roles, usage terms and fee in under 3 minutes.
3. Talent applies in one tap → push when shortlisted → callback scheduled.
4. Agency scouting search → representation offer → talent accepts.
5. Agency submits 5 roster talent to a role; represented talent's direct application auto-links to the agency.
6. Company shares a shortlist link with its client for approval and records the booking.
7. Agency posts a client's brief (client hidden, roster and freelancers), reviews applicants and submits a shortlist to the client.

## 12. Brand & design

**Brand colour: Royal Violet.** UI designs for all three user types are in the [UI design canvas](https://claude.ai/artifact/EojU4EuUYVHispV2uQDxvg) (a copy of each screen's source is in [`design/screens/`](design/screens/)).

**Visual direction: "call sheet".** Built around how casting info is actually read: fees, dates and usage terms in big, scannable type; thin dividers instead of floating cards; flat blocks of violet, ink and coral instead of gradients; photos do the talking (placeholders in the mock-ups).

| Token | Hex | Use |
|---|---|---|
| primary/50 | `#F4F0FF` | Tinted backgrounds |
| primary/100 | `#E9E2FF` | Text on violet blocks, light chips |
| primary/300 | `#B9A3FF` | Labels on ink blocks |
| **primary/600** | **`#6236E8`** | **Primary buttons, links, active tab, progress** |
| primary/800 | `#3F1DA0` | "Fits you" text, links on paper |
| ink | `#17132A` | Body text, secondary buttons, dark blocks |
| paper | `#F5F3EF` | App background |
| surface | `#FFFFFF` | Sheets, bottom bars, inputs |
| line | `#E3DFD8` | Dividers |
| muted | `#5E5A6B` | Secondary text (6:1 on paper) |
| coral | `#FF6B57` | Urgency dots, "Shortlisted", "New"; always with ink text |
| dark/primary | `#A98BFF` | Primary in dark mode (dark text on it) |

Type: **Bricolage Grotesque** (headings, fees) and **Instrument Sans** (UI text), both free Google Fonts; tabular numbers for money and dates.

Rules: white text only on primary/600 or darker; one primary action per screen; touch targets 44 px or more; status never shown by colour alone; dark mode planned from day one.

### Key UX decisions in the designs
- **Action first.** Each role's home leads with what needs a reply (callback to confirm, self-tape due, direct application to handle), then new opportunities.
- **Decision facts on every casting card**: fee, shoot date, usage and location, plus why it fits you, checked against your calendar.
- **Apply shows exactly what gets sent** and asks only what the casting needs (screening question, date confirmations, optional self-tape).
- **No ghosting**: every application moves through visible stages to an outcome.
- **Agency protection is visible**: a talent's direct application shows as "linked to you" for the agency and the casting team.
- **Availability at submission time**: agencies see who's free on the shoot dates before submitting.
- **Casting posts use structured usage terms** (media, territory, duration, exclusivity) with a live "Talent will see" summary.
- **Visual review**: photo grid with one-tap shortlist, then a client approval link.

## 13. Roadmap

| Phase | Duration (indicative) | Scope |
|---|---|---|
| **0. Discovery & design** | 3–5 weeks | Interviews in Singapore with ~6 talent (agency and freelance), ~5 agencies, ~5 casting directors / production houses / creative agencies; study how castings run in WhatsApp/Telegram groups today; choose brand direction; clickable Figma prototype of the 6 flows; Singapore legal review (§5.3); company registration and store accounts |
| **1. MVP** | 4–6 months | Native apps (all roles), API, auth, profiles & comp cards, job posting with usage terms, applications, representation with agency protection, submissions, packages, shortlists, booking records, messaging, push + email, org verification (UEN), reporting & moderation, admin console, mobile web, desktop intro site |
| **Beta** | 4–6 weeks | TestFlight + Play closed testing with your design-partner agencies (5–10) and a handful of production houses/creative agencies |
| **Launch** | — | Store release in Singapore; desktop site; outreach to agencies, casting directors, ad schools, and talent communities |
| **1.5** | +1–2 months | Singpass/Myinfo verification, client shortlist approval links, interface polish from beta |
| **2. Growth** | +3–4 months | WhatsApp notifications for mobile web users, self-tape recorder with sides, callback/fitting scheduling, recommendations, org analytics, Chinese UI, more talent categories (film/TV, events, music) |
| **3. Expand** | ongoing | Malaysia/regional markets (usage territories already modelled), optional payments (Stripe Connect / PayNow) if users ask, desktop tools for heavy casting users, AI-assisted tagging & matching |

**Indicative MVP team (in-house):** 1 product designer, 2 React Native engineers, 1–2 back-end engineers, 1 web engineer (can overlap), part-time QA, founder/PM, part-time legal and trust & safety ops (verification reviews).

## 14. Success metrics
- Talent: profile completion, applications per active talent, % receiving an outcome (no ghosting), % shortlisted.
- Agencies: active agencies, roster size on platform, submissions per casting, offers → signed.
- Companies: time to first qualified applicant, applicants per role, castings resulting in a recorded booking, repeat posting.
- Platform: share of SG ad castings posted on the platform vs only in chat groups, D7/D30 retention, push opt-in, mobile-web → app installs, reports per 1k messages, % verified orgs.

## 15. Remaining open questions
1. Final name and domain (check ACRA, trademark with IPOS, App Store/Play name availability, social handles).
2. Budget and target launch date for the in-house team.
3. Which design partners to interview first, and when.

## 16. Next steps

The MVP is built. What happens next, phase by phase, is in [ROADMAP.md](ROADMAP.md), and the security plan is in [SECURITY.md](SECURITY.md). The list below is the original pre-build list, kept for reference.

1. Review the UI designs; test them with design partners as a clickable prototype.
2. Book a Singapore lawyer for the §5.3 review; incorporate (if not already) and apply for D‑U‑N‑S, Apple and Google developer accounts.
3. Run discovery interviews; build the Figma prototype.
4. Set up the monorepo skeleton (Expo, Next.js, API, shared packages, design tokens), CI and EAS builds.
5. First vertical slice: sign-up → talent profile → company posts casting → talent applies → shortlisted push.
