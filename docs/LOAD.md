# Load test and free-tier check (ROADMAP C4)

Run on 23 Dec 2026 against the real API image on one machine, limited to the sizes we run for free. **Result: ten times launch traffic passes, but two free plans won't last through a busy month.**

## What "launch traffic" means here

These are planning guesses, not measurements. Compare them with the real numbers after the first week.

| | At launch | 10× (tested) |
|---|---|---|
| Registered people | 500 | 5,000 |
| Using the app at the same moment, at the busiest | 50 | 500 |
| Sign-ins a minute, at the busiest | 10 | 100 |
| Visits a day (3 each by 150 people, about 4 minutes long) | 450 | 4,500 |
| API requests a month | about 0.5 million | about 5 million |

## The test

`scripts/load/run.sh` repeats it in about 75 seconds. It needs Docker, and removes everything afterwards.

- **API:** one instance with 1 CPU and 512 MB, as on Cloud Run. Production may run up to 4.
- **Database:** Postgres with 0.25 CPU and 1 GB, Neon's smallest size, reached through PgBouncer like Neon's pooler. It holds 5,000 people, 600 castings, 15,000 applications and 75,000 messages (55 MB).
- **People:** 88% talent, 6% agencies and 6% companies, opening the screens the app opens and sending messages. Website visitors and sign-ins run alongside.
- **Addresses:** all 500 people share 5 internet addresses, the way phone networks do.

It fails on any server error, on any normal use being rate-limited, or if 1 request in 20 takes longer than 0.8 seconds.

## Results

| | Before the fixes | After |
|---|---|---|
| Requests a second | 62 | 71–73 |
| Typical answer (median) | 1.04 s | **0.01 s** |
| Slowest 1 in 20 (p95) | 4.8 s | **0.2 s** warm, 0.6 s from a cold start |
| Server errors | 0 | 0 |
| Normal use rate-limited | 0 | 0 |

- **The limit** is between 500 and 900 people at once on this one small database. At 900 nothing failed, but 1 answer in 20 took over 6 seconds. The database is what runs out first; the API used about half its CPU.
- **The website** answered 50 pages a second for 20 seconds with no errors, 95% within 10 ms.

**Not tested:** the real Cloud Run and Neon (they aren't set up yet), the network time between them, cold starts there, and photo uploads under load. Run the same test against staging once it exists, at a gentler rate, so that it doesn't use up the free allowances.

## What it found, now fixed

1. **Every query was planned from scratch.** Drizzle turns off prepared queries, so planning took twice as long as the queries themselves. The API now prepares the short, repeated ones (`apps/api/src/db/index.ts`).
2. **Rate limits would have locked out ordinary people.** They counted internet addresses, and a phone network puts thousands of customers behind one. Signed-in people are now counted one by one, and only refused session refreshes count against an address. Sign-in codes went from 20 to 40 an hour per address, and code checks from 60 to 200.
3. **The app asked for new messages every 20 seconds, even in the background.** It now asks once a minute, only while it's open. Notifications still bring new messages at once, and tapping one opens the conversation.
4. **The uptime check would have kept the database awake all month.** It loaded the home page, which reads castings. The runbook now points it at a page that doesn't.
5. **Neon could have grown under load** and used up the month's free hours in days. Its size is now fixed at the smallest (`infra/modules/environment/database.tf`).
6. **A failed sign-in email showed a general error.** It now says that emails can't be sent right now, and an alert fires at 70 emails in a day.

## Do we stay inside the free plans?

Allowances checked by web search on 23 Dec 2026, some of them on third-party pages. Check each provider's pricing page before you rely on them.

| Service | Free allowance | At launch | At 10× |
|---|---|---|---|
| Cloud Run requests | 2 million a month | About 0.5 million: **fits** | About 5 million: over, roughly US$1 a month |
| Cloud Run CPU | About 128,000 CPU-seconds a month in Singapore | At most 50,000: **fits** | At most 500,000: over, up to about US$13 a month |
| Neon storage | 1 GB (0.5 GB on some older pages) | Under 0.1 GB: **fits** | Under 0.2 GB: fits |
| **Neon compute** | 100 CU-hours a month: 400 hours at the smallest size, about 13 hours a day | **Doesn't fit** if people use the app from morning to midnight (about 500 hours) | Doesn't fit |
| **Resend emails** | 100 a day, 3,000 a month | **Fits only if invitations are spread out** | Doesn't fit |
| R2, Pages, Expo push | See RUNBOOK | Fits | Fits |

**These two matter because they stop the service, not just cost money:**

- **Neon** suspends the database until the next month when the hours run out, and talented goes down with it. The first weeks with a few partners should fit. Before you open to the public, either move to Neon's paid plan or check usage every few days and be ready to switch.
- **Resend** stops sending at 100 emails a day, so nobody new can sign in until the next day. People stay signed in for 30 days, so this bites on invitation days. Invite at most **60 people a day**, or move to the paid plan (listed at US$20 a month) for launch month.
