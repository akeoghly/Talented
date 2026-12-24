# Runbook: infrastructure, deploys, email and app builds

This covers ROADMAP B1–B4, B11 (monitoring) and B12 (backups). I wrote it so you can follow it step by step. You run these steps with your own sign-ins: I don't hold keys to any of your accounts.

**What's in the repository**

| Part | Where |
|---|---|
| Infrastructure as code (Terraform) | `infra/` (staging and production, in one configuration) |
| Container images | `apps/api/Dockerfile`, `apps/web/Dockerfile` |
| Deploys | `.github/workflows/deploy.yml` and `.github/scripts/roll-out.sh` |
| Checks on every push | `.github/workflows/ci.yml`: Terraform format, validate and mocked tests; both images built |
| App builds | `apps/mobile/eas.json`, `apps/mobile/app.config.ts` |

**What it creates**

| | Staging | Production |
|---|---|---|
| Website | `staging.talented.sg` | `talented.sg` (`www.` redirects to it) |
| API | `staging-api.talented.sg` | `api.talented.sg` |
| Admin page | `staging-admin.talented.sg` | `admin.talented.sg` |
| Mobile web app (Cloudflare Pages) | `staging-app.talented.sg` | `app.talented.sg` |
| Google Cloud project | its own | its own |
| Neon Postgres (Singapore) | its own project | its own project |
| R2 photo bucket (Asia-Pacific) | `talented-photos-staging` | `talented-photos-production` |

Staging uses `staging-…` names, not `….staging.talented.sg`, because Cloudflare's free certificate covers only one level of sub-domain.

---

## Before you start

- **Accounts:** the B0 accounts exist, with passkeys or authenticator-app 2FA:
  - Google Cloud (billing account with a US$1 budget alert)
  - Cloudflare, with talented.sg on it
  - Neon
  - Resend
  - Expo
  - Apple Developer and Google Play, for the store apps
- **Tools on your computer:**
  - `gcloud`
  - Terraform 1.14 or later
  - Node 22 with pnpm 10
  - optionally `gh` (GitHub's command-line tool)
- **The `main` branch is the default branch** and has its ruleset (G1.md). Deploys run only from `main`.
- **This repository's id is `1492287967`.** Terraform uses the id rather than the name, so a renamed repository, or someone taking its old name, can't deploy.

## Step 1. Google Cloud projects and the Terraform state bucket

```bash
gcloud auth login
```

```bash
gcloud auth application-default login
```

Create one project for each environment. Project ids are global, so add a short suffix of your own:

```bash
gcloud projects create talented-staging-XXXX --name="talented staging"
```

```bash
gcloud projects create talented-prod-XXXX --name="talented production"
```

Link both projects to your billing account:

```bash
gcloud billing projects link talented-staging-XXXX --billing-account=YOUR-BILLING-ACCOUNT
```

```bash
gcloud billing projects link talented-prod-XXXX --billing-account=YOUR-BILLING-ACCOUNT
```

Create the bucket that holds Terraform's state, in the production project:
- Singapore only
- private (uniform access, no public access)
- versioned, so a bad apply can be undone

```bash
gcloud storage buckets create gs://talented-tfstate-XXXX --project=talented-prod-XXXX --location=asia-southeast1 --uniform-bucket-level-access --public-access-prevention
```

```bash
gcloud storage buckets update gs://talented-tfstate-XXXX --versioning
```

**The state contains secrets.** Terraform generates them: the database passwords, the JWT key, the sign-in pepper and the R2 key. Only your own account should be able to read this bucket. Don't grant anyone else access to it.

## Step 2. Keys for Terraform, and Resend

**Cloudflare: an API token for Terraform.**
- Where: My Profile › API Tokens › Create custom token.
- Account permissions:
  - Account API Tokens: Edit
  - Workers R2 Storage: Edit
  - Cloudflare Pages: Edit
  - Email Routing Addresses: Edit
- Zone permissions, for talented.sg only:
  - DNS: Edit
  - Zone Settings: Edit
  - Transform Rules: Edit
  - Email Routing Rules: Edit
- Restrict it to your own IP if you like.
- Keep it in your password manager.

**Neon:** create an API key (Account settings › API keys). If your Neon account is an organisation, also note the organisation id.

**Resend:**
1. Add the domain `talented.sg`.
   - Choose the **Tokyo (ap-northeast-1)** region. It's the closest to Singapore.
   - Copy the `p=…` value Resend shows for the `resend._domainkey` record. Terraform creates the DNS records; you don't add them by hand.
2. Create two API keys with **Sending access** for talented.sg only: one for staging, one for production.

**Google Search Console:** verify ownership of `talented.sg` as a Domain property. Google needs this before it lets Cloud Run serve your domains.
- Do it with the same Google account that runs Terraform.
- Search Console gives you a TXT record. Add it in Cloudflare by hand; Terraform doesn't manage it.

## Step 3. Settings for Terraform

In `infra/`, copy `terraform.tfvars.example` to `terraform.tfvars` and fill it in:
- your project ids
- your Cloudflare account id and zone id (both on the zone's overview page)
- `github_repository_id = "1492287967"`
- `resend_dkim_public_key`

Git ignores `terraform.tfvars`.

Secrets and your email address go in environment variables, never in a file in the repository:

```bash
export CLOUDFLARE_API_TOKEN='…'
```

```bash
export NEON_API_KEY='…'
```

```bash
export TF_VAR_resend_api_key_staging='re_…'
```

```bash
export TF_VAR_resend_api_key_production='re_…'
```

```bash
export TF_VAR_admin_emails='["you@your-maak-address"]'
```

```bash
export TF_VAR_email_forward_to='you@your-maak-address'
```

## Step 4. First apply (DNS straight to Google)

```bash
cd infra
```

```bash
terraform init -backend-config="bucket=talented-tfstate-XXXX"
```

```bash
terraform plan -out=first.plan
```

Read the plan. Then apply it:

```bash
terraform apply first.plan
```

**Cloudflare Email Routing:** it emails your address once to confirm it. Click the link, or forwarding doesn't start.

**If an apply fails part-way:** run `terraform apply` again. Most failures are a Google API that was enabled seconds earlier.

**If your Google organisation forbids public services:** the policy that blocks `allUsers` makes the `public` IAM members fail. Allow public Cloud Run services in those two projects, in IAM › Organization policies.

## Step 5. GitHub environments

In the repository's Settings › Environments, create two environments.

| Environment | Deployment branches | Required reviewers |
|---|---|---|
| `staging` | `main` only | none |
| `production` | `main` only | you |

Then:
1. Show the variables for both environments:
   ```bash
   terraform output github_environment_variables
   ```
2. Add each value as an environment **variable** (not a secret) on the GitHub environment of the same name.
3. Show the Pages deploy token:
   ```bash
   terraform output -raw pages_deploy_token
   ```
4. Add it as a **secret** named `CLOUDFLARE_PAGES_TOKEN` on both environments. It can upload Pages deployments and do nothing else.

## Step 6. Certificates, then Cloudflare in front

Google issues the certificate for each custom domain. That can take 15 minutes to a few hours after the DNS records exist. Check progress:

```bash
terraform output domain_mappings
```

Once every mapping for an environment shows `Ready`, put Cloudflare in front of it:

1. In `terraform.tfvars`, set `edge_enabled = { staging = true, production = true }`.
2. Run `terraform apply`.

That one change:
- turns on Cloudflare's proxy (orange cloud) for the Cloud Run records
- makes Cloudflare add the edge secret to every API request
- makes the API require that secret, and trust two proxy hops for the client IP
- makes sign-in emails show the requester's approximate location

**Check** that the API now refuses anything that doesn't come through Cloudflare. This request goes straight to Google's front end, so it should answer 403:

```bash
curl -s -o /dev/null -w '%{http_code}\n' --resolve api.talented.sg:443:216.239.32.21 https://api.talented.sg/auth/code -X POST
```

## Step 7. First deploy

Merge to `main`. The **Deploy** workflow then:
1. builds both images
2. migrates the staging database
3. deploys staging and checks it answers
4. waits for your approval
5. copies the same images to production by digest, migrates, deploys and checks again

The mobile web app goes to Cloudflare Pages in the same jobs.

**The first migration** also gives `talented_app` (the API's own database role) row access only:
- no creating, altering or dropping tables
- no changing or deleting audit log rows

**Migrations must be backward-compatible.** The previous version keeps serving for the minute between the migration and the new revision. So:
- add columns as nullable, or with defaults
- remove a column only in a later release, once no running version reads it

### Rolling back

Each deploy is a new Cloud Run revision. To go back to the previous one:

```bash
gcloud run revisions list --service api --region asia-southeast1 --project talented-prod-XXXX
```

```bash
gcloud run services update-traffic api --to-revisions REVISION-NAME=100 --region asia-southeast1 --project talented-prod-XXXX
```

Do the same for `web`. Database migrations aren't rolled back automatically. Because they're backward-compatible, the old revision runs fine on the new schema.

## Step 8. App builds (Expo)

```bash
cd apps/mobile
```

```bash
npx eas-cli@latest login
```

```bash
npx eas-cli@latest init
```

`eas init` prints a project id. Put it in `app.json` under `expo.extra.eas.projectId` and commit it. It isn't secret. Preview and production builds refuse to start without it.

### Push notification credentials

**iOS:** run `npx eas-cli@latest credentials`, choose iOS, and let it create a push key (APNs) in your Apple account. Expo stores the key.

**Android:**
1. Create a Firebase project. The free plan is enough.
2. Add the Android app with the package name `sg.talented.app`.
3. Download `google-services.json`.
4. Upload it to Expo as a **file** environment variable named `GOOGLE_SERVICES_JSON`, for the preview and production environments. `app.config.ts` reads it from there, so it isn't committed.
5. Create a service account key for FCM V1 (Firebase › Project settings › Service accounts).
6. Upload that key with `npx eas-cli@latest credentials` (Android › Push notifications). Expo stores it; it never goes in the repository.

### Builds

Builds for your test phones (they talk to staging):

```bash
npx eas-cli@latest build --profile preview --platform all
```

Store builds (they talk to production):

```bash
npx eas-cli@latest build --profile production --platform all
```

Then:
1. Set `PUSH_ENABLED=1`:
   - set `push_enabled = { staging = true, production = true }` in `terraform.tfvars`
   - run `terraform apply`
2. Sign in on a test phone and check that a notification arrives.

### No over-the-air updates

Expo signs over-the-air updates only on its paid plans. SECURITY.md §4.10 requires updates to be signed, so the apps don't take over-the-air updates at all: `updates.enabled` is false, and `expo-updates` isn't installed. Every fix ships as a store build.

That means:
- **Plan for store review time** when you schedule fixes.
- **Builds are limited on Expo's free plan,** so batch fixes into fewer builds.

## Step 9. Email checks (B3)

1. From staging, request a sign-in code to the address mail-tester.com gives you. Aim for a score of **9/10 or better**.
2. Look at Resend's dashboard: talented.sg should show SPF and DKIM as verified.
3. DMARC starts at `p=quarantine`. Reports arrive at dmarc@talented.sg, which forwards to you.
4. After two clean weeks, and by launch at the latest (gate G3):
   - set `dmarc_policy = "reject"` in `terraform.tfvars`
   - run `terraform apply`

The sign-in code email shows:
- the code
- the device that asked for it
- the approximate place (once Cloudflare is in front)
- a **This wasn't me** link

The link opens `/not-me` on the website. Nothing happens until the person presses **Sign me out everywhere**, so a mail scanner opening the link does nothing. Pressing it cancels the code and ends every session on the account.


## Step 10. Monitoring and alerts (B11)

The code is ready; it stays silent until you give it somewhere to send reports. Error reports are scrubbed before they leave the server or the phone (`packages/core/src/scrub.ts`): no names, emails, codes, tokens, IP addresses, message text or request bodies.

**Sentry (errors and spike alerts)**

1. Sign up at sentry.io on the free plan, and choose the **EU (Germany)** data region. The privacy notice says Germany, and the region can't be changed later.
2. Create two projects:
   - `talented-server` (platform Node.js), used by the API, the scheduled jobs and the website
   - `talented-app` (platform React Native)
3. In each project's **Settings → Security & Privacy**, turn on **Data Scrubber**, **Use Default Scrubbers** and **Prevent Storing of IP Addresses**. These repeat our own scrubbing on Sentry's side.
4. Server DSN: copy `talented-server`'s DSN (Settings → Client Keys) into `terraform.tfvars`, then run `terraform apply`:
   ```hcl
   sentry_dsn = { staging = "https://…@o….ingest.de.sentry.io/…", production = "https://…@o….ingest.de.sentry.io/…" }
   ```
   One DSN for both is fine: events carry `environment` = staging or production.
5. App DSN: in `apps/mobile`, store `talented-app`'s DSN as an EAS variable for both build environments (a DSN only lets clients send events, so plain text is fine). The next app build picks it up:
   ```bash
   npx eas-cli env:create --name EXPO_PUBLIC_SENTRY_DSN --value "https://…" --environment preview --environment production --visibility plaintext
   ```
   For the mobile web app, add the same value as `EXPO_PUBLIC_SENTRY_DSN` to the `staging` and `production` GitHub environments' variables, so its CSP allows Sentry.
6. Optional, for readable app stack traces: create an organisation auth token in Sentry with only the `project:releases` and `org:read` scopes, and save it as an EAS **secret** `SENTRY_AUTH_TOKEN`, with `SENTRY_ORG` and `SENTRY_PROJECT=talented-app` as plain variables. Without them the build skips uploading source maps.
7. Alerts to your phone: install the Sentry app and sign in. In Sentry, **Alerts → Create Alert → Issues**, project `talented-server`, and make three rules, each notifying you by email and mobile push:
   - **New problem:** "A new issue is created", environment production.
   - **Spikes:** "The event's tags match `alert` equals `spike`", every time, at most once every 5 minutes. These come from the hourly counters in `apps/api/src/monitoring.ts` (sign-in codes, wrong codes, held messages, reports, admin sign-in failures).
   - **Error surge:** "The issue is seen more than 50 times in 1 hour".
   Make the first rule for `talented-app` too.
8. **Gate check:** send a test alert from production and confirm it reaches your phone:
   ```bash
   gcloud run jobs execute scheduled-jobs --region asia-southeast1 --project PRODUCTION_PROJECT_ID --args="--import,tsx,src/jobs.ts,test-alert" --wait
   ```

**Uptime checks**

1. Sign up at UptimeRobot (free plan: checks every 5 minutes). When you sign up, check that the free plan's terms allow a business's site; if they don't, Better Stack's free tier works the same way.
2. Add three HTTP(S) monitors:
   - `https://api.talented.sg/health`, keyword `"ok":true`
   - `https://talented.sg/privacy` (not the home page: that one reads the database, and a check every 5 minutes would keep Neon awake and use up its free hours)
   - `https://app.talented.sg/`
3. Install the UptimeRobot app for push alerts, and add your email as a second alert contact.
4. Optionally add a public status page at `status.talented.sg`.

**Tuning:** the spike thresholds are set well above launch traffic. If an alert fires for normal growth, raise that number in `SPIKES` (`apps/api/src/monitoring.ts`) and deploy.


## Step 11. Backups and the restore drill (B12)

Two layers protect the production database:

| | Neon's restore window | Nightly backup |
|---|---|---|
| What | Point-in-time restore inside Neon | `pg_dump`, encrypted with **age**, in the private bucket `talented-backups-production` |
| How far back | 6 hours (`neon_history_retention_seconds`; the free plan's limit) | 30 days, one per night |
| Use it when | A mistake in the last few hours | Anything older, or Neon itself is lost |
| Who can read it | Anyone with Neon access | Only someone holding your age private key |

The backup job (`.github/workflows/backup.yml`, 02:17 Singapore time) reads the database as `talented_backup`, which can only read. It streams the dump straight into age, so no unencrypted copy is ever written. Its R2 key can write to the backup bucket and nothing else, and the bucket lock stops even that key deleting or replacing a backup for 14 days.

**Set up**

1. Make the key pair on your own computer, with age installed (`brew install age`, or your system's package manager):
   ```bash
   age-keygen -o talented-backup-key.txt
   ```
   Save the **whole file** in your password manager as "talented backup key", then delete the file. Without it no backup can be opened, by you or anyone else. Copy the `age1…` public key it printed.
2. Apply Terraform (backups are on for production), then:
   ```bash
   terraform output backup_service_account
   ```
3. In GitHub, **Settings → Environments → New environment** `production-backup`:
   - Deployment branches: **main** only. No required reviewers (the schedule must be able to run it).
   - Variables: `GCP_WIF_PROVIDER` and `GCP_PROJECT` (the same values as the `production` environment), `GCP_BACKUP_SA` (the output above), `AGE_RECIPIENT` (the `age1…` public key).
   - No secrets.
4. **Actions → Backup → Run workflow.** Then check the file appears in Cloudflare under R2 → `talented-backups-production`.
5. Until this step is done, the nightly run stops at its first step with a warning that backups aren't set up, and it runs only from `main` (Google trusts no other branch). Once any of the four variables is set, a missing one fails the run.
6. Failure alerts: GitHub emails you when a scheduled run fails (Settings → Notifications → Actions). GitHub pauses scheduled workflows after 60 days without commits; if that happens, re-enable it on the Actions tab.

**Restore drill** (before launch, then every 3 months, and the steps for a real restore)

1. In Cloudflare, **R2 → Manage API tokens → Create**: Object Read only, bucket `talented-backups-production`, expiring in 1 day.
2. In Neon (production project), **Databases → New database** `restore_drill`, owned by `talented_owner`. Copy its connection string.
3. Recreate the key file from your password manager as `~/.config/talented/backup-key.txt`, then:
   ```bash
   export R2_ACCOUNT_ID=YOUR_ACCOUNT_ID AWS_ACCESS_KEY_ID=TOKEN_ID AWS_SECRET_ACCESS_KEY=TOKEN_SECRET
   ```
   ```bash
   aws s3 ls s3://talented-backups-production --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com"
   ```
   ```bash
   time scripts/restore-backup.sh s3://talented-backups-production/NEWEST_FILE "postgresql://…/restore_drill?sslmode=verify-full&sslrootcert=system"
   ```
4. Compare the row counts it prints with production's, from Neon's SQL editor (`select count(*) from users;` and so on). Add a line to the log below.
5. Drop `restore_drill`, delete the key file and the R2 token.

For a **real restore**, restore into a new database the same way, check it, then point the API at it (the database name in `local.app_database_url`, `infra/modules/environment/database.tf`), apply and redeploy. Re-run the migration job first so the app role gets its grants.

If the private key is ever lost or exposed: make a new pair, update `AGE_RECIPIENT`, and run the backup by hand. Backups made with the old key expire within 30 days.

**Drill log**

| Date | Where | Database | Backup (encrypted) | Restore time | Result |
|---|---|---|---|---|---|
| 21 Dec 2026 | Local Postgres 16, S3 stand-in, by Claude | 75 MB: demo data plus 200,000 messages, 100,000 audit entries, 50,000 notifications | 1.8 MB | 1.8 s | All 26 tables identical by checksum; the audit log trigger restored; migrations had nothing to apply. A wrong key and a non-empty target were both refused with nothing written. |
| | Production (Neon), by you | | | | |

---

## Step 12. Android APK releases from GitHub

The **Release APK** workflow (`.github/workflows/release.yml`) builds the Android app as an APK on GitHub's runners, for testers and direct downloads. Play Store builds still go through EAS (step 8).

- **Run it by hand** (Actions → Release APK → Run workflow): pick `preview` (staging servers) or `production`. The APK and its `.sha256` file are kept with the run for 30 days.
- **Tag a release**: set `expo.version` in `apps/mobile/app.json`, commit, then push the tag `v<version>` (for example `v0.1.0`). The workflow builds a production APK and attaches it to a **draft** GitHub Release; check it, then publish.

Each build's version code is 1000 plus the workflow's run number. The servers come from the matching profile in `apps/mobile/eas.json`.

### The release key (once)

1. On your computer, make the key. Keep the password in your password manager:
   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore talented-release.keystore -alias talented -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=talented, O=Maak, C=GB"
   ```
2. Back it up somewhere safe (the password manager accepts files). **If it's lost, installed copies can't be updated**: people have to uninstall and reinstall.
3. In GitHub → Settings → Environments, open (or create) `android-release`:
   - Deployment branches and tags: choose *Selected*, add the tag rule `v*` and the branch `main`.
   - Secrets: `ANDROID_KEYSTORE_BASE64` (the output of `base64 -w0 talented-release.keystore`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`talented`). `ANDROID_KEY_PASSWORD` only if it differs from the keystore password.
   - Optional secret `GOOGLE_SERVICES_JSON`: the contents of Firebase's `google-services.json`, for push notifications on Android.
   - Optional, as in step 10: variable `EXPO_PUBLIC_SENTRY_DSN`; secret `SENTRY_AUTH_TOKEN` with variables `SENTRY_ORG` and `SENTRY_PROJECT` for readable stack traces.
4. Delete the local `.keystore` copy once it's backed up, or keep it out of the repository (`*.keystore` and `*.jks` are gitignored).

Rules the workflow enforces: production APKs need the release key and the EAS project id (step 8), and a tag must match `expo.version`. Without the key, a preview APK is still built but signed with React Native's public debug key, named `-debug-signed`, and fit for testing only.

This key isn't the Play Store's (EAS holds that one), so an APK install and a Play Store install can't update each other; uninstall one to switch.

## Step 13. A second lock on the admin page

Cloudflare Access asks for a sign-in before the admin page even loads. It's free for up to 50 users.

1. In Cloudflare, open **Zero Trust** and choose the Free plan. It may ask for a payment card.
2. **Access › Applications › Add › Self-hosted:** name `talented admin`, domain `admin.talented.sg`, session 8 hours.
3. Add a policy: action **Allow**, include **Emails**, your address only.
4. Do the same for `staging-admin.talented.sg`.
5. Open `https://admin.talented.sg` in a private window. Cloudflare should ask for your email first.

It can't be walked around: the API answers admin requests only from our own website, which proves itself with `WEB_SECRET` (Terraform makes it). The website in turn answers only through Cloudflare.

## Free-tier limits (check each when you set up)

These are the limits as I understand them. Providers change them, so check each one on its pricing page during setup and correct this table.

| Service | Free allowance | What we use |
|---|---|---|
| Cloud Run | 2 million requests, about 128,000 vCPU-seconds in Singapore (180,000 in cheaper regions) and 360,000 GiB-seconds a month, per billing account | 2 services and 2 jobs per environment; they scale to zero; max 1 (staging) and 4 (production) instances |
| Artifact Registry | 0.5 GB storage | Images about 220 MB per commit, shared layers; old versions deleted after 7 days, 3 most recent kept |
| Secret Manager | 6 active secret versions, 10,000 accesses a month | 2 secrets per environment (the API's secrets are one file) |
| Cloud Scheduler | 3 jobs per billing account | 1 per environment |
| Cloud Logging | 50 GiB per project a month; kept 30 days | Request logs |
| Neon | Per project: 1 GB storage (0.5 GB on some pages), 100 CU-hours a month (400 hours at our size), a 6-hour restore window | 1 project per environment |
| Cloudflare R2 | 10 GB storage, 1 million writes and 10 million reads a month, no download fees | Photos, 2 sizes each |
| Cloudflare Pages | Unlimited bandwidth; we upload builds, so build minutes aren't used | Mobile web app |
| Cloudflare DNS, proxy, Email Routing | Free | |
| Resend | 3,000 emails a month, 100 a day, 1 domain | Sign-in codes for both environments share these |
| Expo | Push is free; a small number of builds a month | Batch builds |
| Firebase Cloud Messaging | Free | Android push |
| Sentry | 5,000 errors a month, 1 user, 30 days' history | Server and app errors, spike alerts |
| UptimeRobot | 50 monitors, checked every 5 minutes | 3 monitors |
| GitHub Actions | Free minutes for private repositories; unlimited for public | Nightly backup, about 1 minute |

**Watch these first:**
- **Resend's 100 emails a day.** Each sign-in is one email. An alert fires at 70. Invite at most 60 people a day.
- **Neon's compute hours.** When they run out, Neon suspends the database until next month and talented is down.

Both will need a paid plan before real traffic arrives. [LOAD.md](LOAD.md) has the sums.

## Rotating secrets (SECURITY.md §4.13)

| Secret | When | How |
|---|---|---|
| JWT key | Every 90 days | 1. Copy the current value into `JWT_PREVIOUS_SECRET`, with `JWT_PREVIOUS_KID` set to the old kid. Today that means adding both to `local.api_secrets` in `infra/modules/environment/secrets.tf`. 2. Run `terraform apply -replace=module.production.random_password.jwt`. 3. Redeploy. 4. After 15 minutes, remove the previous key. |
| Database passwords | Every 90 days | 1. Reset the role's password in Neon. 2. Run `terraform apply -refresh-only`, then `terraform apply` to update the secret. 3. Redeploy. |
| Sign-in pepper | Only if leaked | Run `terraform apply -replace=module.production.random_password.pepper`, then redeploy. Live sign-in codes and "This wasn't me" links stop working, which is acceptable. |
| Store reviewers' code | After each review, or if it gets out | STORE.md "Review accounts". |
| Resend key | When someone's access ends | 1. Create a new key in Resend. 2. Update `TF_VAR_resend_api_key_*`. 3. Run `terraform apply`, then redeploy. 4. Delete the old key. |
| R2 key | If leaked | Run `terraform apply -replace=module.production.cloudflare_account_token.r2`, then redeploy. |
| Backup R2 key or database role | If leaked | Run `terraform apply -replace=module.production.cloudflare_account_token.backup[0]` (or reset `talented_backup`'s password in Neon, then `terraform apply -refresh-only` and `terraform apply`). The next backup picks it up. |
| Backup age key | If lost or leaked | See step 11. |
| Website secret (`WEB_SECRET`) | If leaked | Run `terraform apply -replace=module.production.random_password.web`, then redeploy both services. |
| Edge secret | If leaked | Run `terraform apply -replace=module.production.random_password.edge`, then redeploy. |
| Pages deploy token | If leaked | Run `terraform apply -replace=cloudflare_account_token.pages_deploy`, then update the GitHub secret. |

**Redeploy** means re-running the Deploy workflow, or running `gcloud run services update api --region asia-southeast1 --project …`. Cloud Run reads the secret file when an instance starts.

## Monthly checks

1. **Certificates:** Google renews them on its own, and renewal works through the Cloudflare proxy. If a mapping in `terraform output domain_mappings` isn't `Ready`:
   - set that environment's `edge_enabled` to false
   - apply
   - wait until it's Ready again
   - set it back to true and apply
2. **Usage:** look at Google Cloud billing and Neon usage against the free-tier table above. In the first month after launch, look at Neon every few days.
3. **Expo builds:** check how many are left this month before planning a release.
4. **`security.txt`:** its expiry date is in `apps/web/app/.well-known/security.txt/route.ts`. When less than 2 months are left, set it to 11 months ahead and deploy.
