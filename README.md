# talented

A product of **Maak** (UK), launching at **talented.sg**. A mobile-first marketplace in Singapore connecting advertising talent with talent agencies, and letting companies and agencies post castings.

- **iOS and Android apps** (`apps/mobile`, React Native + Expo): the full experience for talent, agencies and companies, with push notifications
- **Mobile web app**: the same Expo app exported for the browser. It's lighter, with no push notifications
- **Desktop website** (`apps/web`, Next.js): the intro site, public casting pages and client package links
- **API** (`apps/api`, Fastify + Drizzle + Postgres) and **shared rules** (`packages/core`)

Docs:
- [docs/PLAN.md](docs/PLAN.md): full product and technical plan
- [docs/ROADMAP.md](docs/ROADMAP.md): phased plan from the MVP to launch and project completion
- [docs/SECURITY.md](docs/SECURITY.md): security and privacy plan, current findings and security gates
- [docs/ASVS-L1.md](docs/ASVS-L1.md), [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md), [docs/LOAD.md](docs/LOAD.md): Phase C test results
- [docs/INCIDENTS.md](docs/INCIDENTS.md): what to do when something goes wrong
- [docs/STORE.md](docs/STORE.md): App Store and Google Play drafts
- [docs/design/](docs/design/): UI designs for talent, agency and company screens
- [docs/presentation/](docs/presentation/): concept presentation deck

## Run it locally

You need Node 22+ and pnpm 10 (`corepack enable`).

```bash
pnpm install
```

Start the API on http://localhost:4000. It uses an embedded Postgres (PGlite) in `apps/api/.data`, runs migrations and loads demo data, so there is nothing else to install. Settings are in [apps/api/.env.example](apps/api/.env.example); the API refuses to start on a server without safe ones.

```bash
pnpm dev:api
```

Start the app. Press `w` for the browser, or scan the QR code with Expo Go.

```bash
pnpm dev:mobile
```

The API only listens on your own computer by default. To try the app on a phone, start the API on your network with the dev shortcuts off. Sign-in codes are then printed in the API's terminal:

```bash
HOST=0.0.0.0 DEV_LOGIN=0 pnpm dev:api
```

Then point the app at your computer's address:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:4000 pnpm dev:mobile
```

Checks (the same ones CI runs):

```bash
pnpm lint && pnpm -r typecheck && pnpm test
```

Start the website on http://localhost:3000:

```bash
pnpm dev:web
```

### Demo accounts

On the welcome screen, tap **Talent**, **Agency** or **Company** under "Open a demo account". You can also sign in by email: in development the 6-digit code is filled in for you.

| Role | Email | What to try |
|---|---|---|
| Talent | daniel@example.com | Castings feed, apply, the callback invite in Inbox, the held scam message, calendar |
| Agency | amanda@example.com | Today, roster week, submit from roster, roster talent settings, packages, scout |
| Company | grace@example.com | Your castings, applicants (shortlist, callback, book), post a casting |

Public pages: http://localhost:3000/c/c_telco (casting) and http://localhost:3000/p/demo-lumiere-7f3k9q (client package).

All demo people and companies are fictional.

### Checks

```bash
pnpm typecheck
```

```bash
pnpm test
```

## Layout

```
packages/core   Types, zod schemas, business rules (agency protection, stages, 18+, UEN), design tokens, demo seed
apps/api        Fastify API, Drizzle schema and migrations, integration tests
apps/mobile     Expo Router app: (talent), (agency) and (company) tab groups plus shared screens
apps/web        Next.js site: / intro, /c/[id] casting, /p/[token] package
```

Environment variables for each app are listed in its `.env.example`.

## What works now

- Email code sign-in, talent setup (18+ check), agency and company setup (UEN format check; new businesses wait as "pending" until verified)
- Talent: feed with filters, fit hints and clash checks, casting detail, two-tap apply with date confirmation, screening question and self-tape link, application stages, calendar
- Agency protection: represented talent applying directly are linked to their agency, which is copied in and credited; per-talent rules (copy me in, through me only, free outside my divisions)
- Agencies: Today, roster week with nudges, submissions with clashes flagged, roster settings and notes, client packages (no contact details, expire in 14 days), scouting freelancers, posting castings for their own clients
- Companies: post castings with usage and who-can-apply, applicant review (shortlist, callback, book, not selected)
- Messaging: threads per casting, callback invites whose address is shown only after the talent confirms, messages asking for fees or deposits held for review
- Notifications are stored for every event and sent with Expo push when `PUSH_ENABLED=1`

## Not done yet

The full plan for everything below is in [docs/ROADMAP.md](docs/ROADMAP.md). Security fixes for gate G1 are in; see [docs/G1.md](docs/G1.md) and [docs/SECURITY.md](docs/SECURITY.md) before deploying anywhere.


- ACRA verification is manual: set `orgs.verification` to `verified` after checking
- Photo, reel and self-tape upload (needs object storage such as S3 or R2)
- Push needs an EAS project id (`expo.extra.eas.projectId` in `app.json`) and a real device
- Email codes need a Postmark token; without one they are printed in the API log
- App icons and splash are Expo placeholders
- Billing (Stripe on the website), Singpass sign-in, admin tools for reviewing held messages and verifying businesses
