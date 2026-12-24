# Store listings (ROADMAP C5)

Everything to paste into App Store Connect and Play Console. **Submit both by Wed 13 Jan 2027.** I can't see your accounts, and Apple and Google reword their forms, so if a question isn't here or reads differently, send it to me.

## Do these first

- [ ] **Apple's age-rating questions by Tue 12 Jan.** Apple requires its newest questions to be answered by then, and an unanswered form can block your submission the next day.
- [ ] **Check that Play Console is an organisation account in Maak's name.** A *personal* account opened after 13 Nov 2023 must run a closed test with at least 12 testers for 14 days in a row before it can publish. To launch on 26 Jan that test would have to start by about **8 Jan**. Other sites say that organisation accounts are exempt; confirm it in Play Console.
- [ ] **Set up the review accounts** and turn on their sign-in code (see "Review accounts").
- [ ] **Retake the screenshots.** The six in `apps/mobile/store/` use drawn portraits. Use real, consented photos.
- [ ] **Fill in Maak's details** in `apps/web/lib/company.ts`, because reviewers open the privacy notice.
- [ ] **Have production live** at talented.sg and api.talented.sg. Reviewers use the real thing.

## Listing text

| Field | Text | Length |
|---|---|---|
| Name (both stores) | talented: casting Singapore | 27 of 30 |
| Subtitle (Apple) | Castings, agencies, bookings | 28 of 30 |
| Short description (Google) | Find castings in Singapore, or cast verified talent. Talent never pay a fee. | 76 of 80 |
| Keywords (Apple) | actor,model,audition,extras,talent agency,TVC,commercial,modelling,acting,booking,host,film,print | 97 of 100 |
| Category | Business | |
| Price | Free, no in-app purchases | |
| Availability | Singapore only at launch | |

**Description (both stores)**

> talented connects actors, models, hosts and creators in Singapore with the agencies and companies casting them.
>
> TALENT
> • See open castings with the fee, dates and usage up front
> • Apply in a minute, directly or through your agency
> • Get callback invites and messages in one place
> • Keep your calendar and photos up to date
> • Free, with every feature. Nobody on talented may ask you to pay
>
> AGENCIES
> • Your whole roster on one screen, with everyone's week
> • Submit several people to a role at once
> • Send clients a private package link that you can turn off
> • Post castings for your own clients
>
> COMPANIES
> • Post a casting in minutes
> • Compare applicants side by side, shortlist and invite to callback
>
> SAFER BY DESIGN
> • Every business is checked against ACRA records before it can post or message
> • Messages that ask for money are held until a person has read them
> • Report or block anyone
> • The exact callback address is shown only after you confirm
>
> For people aged 18 and over. talented is a product of Maak.

**What's new:** First release.

**Links**

| Field | Address |
|---|---|
| Privacy policy | https://talented.sg/privacy |
| Support | https://talented.sg/guidelines (support@talented.sg) |
| Marketing | https://talented.sg |
| Account deletion (Google asks for it) | https://talented.sg/delete-account |

## Age rating: 18+

Apple replaced 17+ with 18+ in 2025. Answer the questions truthfully, then **choose the higher rating of 18+ yourself**, because our terms require it.

| Topic | Answer |
|---|---|
| Violence, sexual content, nudity, drugs, gambling, horror, medical, contests | None |
| Messaging or chat between users | **Yes** |
| User-generated content | **Yes**, with reporting, blocking and a person reviewing |
| Advertising | No |
| Unrestricted web access | No |
| Dating and relationships | No |
| Shares a person's real-world location with others | No. The app never reads the phone's location. A business can type a callback address for the talent it invites |
| Parental controls | None |
| Age checks | People give a date of birth at sign-up, and under-18s are refused. It isn't checked against an ID |

**Google's content rating form (IARC):** category "Utility, productivity, communication or other"; users can interact and exchange content: **Yes**; shares location: **No**; digital purchases: **No**. **Target audience:** 18 and over only. **Ads:** No.

## Privacy answers

Both forms must match the [privacy notice](../apps/web/app/privacy/page.tsx). I checked these against the database schema and the app's code on 23 Dec 2026. The same list is built into the iPhone app as its privacy manifest (`apps/mobile/app.json`).

### Apple: App Privacy

- **Do you or your partners collect data?** Yes.
- **Is any of it used for tracking?** **No**, for every type.
- **Purpose:** *App Functionality*, for every type.

| Apple's type | What it is in talented | Linked to the person |
|---|---|---|
| Name | Your name and the name on your profile | Yes |
| Email Address | How you sign in | Yes |
| Coarse Location | The area you say you're based in. Never read from the phone | Yes |
| Photos or Videos | Profile photos | Yes |
| Emails or Text Messages | Messages inside talented | Yes |
| Other User Content | Profile, castings, applications, calendar, reports | Yes |
| User ID | Account number | Yes |
| Device ID | The address for push notifications | Yes |
| Other Data Types | Birth year, playing age, height, languages | Yes |
| Crash Data | Crash reports with personal details removed | **No** |

**Not collected:** phone number, home address, payment details, health, contacts, browsing or search history, precise location, purchases, advertising data, product interaction.

### Google: Data safety

- **Collects or shares user data:** Yes.
- **Encrypted in transit:** Yes. **People can ask for deletion:** Yes, in the app and at the link above.
- **Shared with third parties:** **No.** Google doesn't count service providers, or data a person chooses to send. Talent choose to apply, and Scout is off until they turn it on.
- **Processed only for a moment:** No, for every type. **Purpose:** App functionality for all. Add *Fraud prevention, security and compliance* for email, user IDs and messages, and *Account management* for name and email.

| Google's type | Required or optional |
|---|---|
| Personal info: name, email address, user IDs | Required |
| Personal info: other info (birth year, playing age, height, languages) | Required (height is optional) |
| Location: approximate location (the area you're based in) | Required for talent |
| Messages: other in-app messages | Optional |
| Photos and videos: photos | Optional |
| App activity: other user-generated content | Optional |
| App info and performance: crash logs, diagnostics | Required |
| Device or other IDs (push notifications) | Optional |

### Other declarations

- **Apple export compliance:** only standard encryption (HTTPS). Already answered in the app (`ITSAppUsesNonExemptEncryption: false`).
- **Google:** not a news, health, finance or government app. No advertising ID.

## Review notes (paste into both)

> talented is a casting platform for Singapore's advertising industry. Users are talent, talent agencies, and companies that cast. It's for people aged 18 and over.
>
> SIGN IN: there are no passwords. Enter one of these email addresses, tap to get a code, then enter CODE. The code is always the same for these accounts, and no email is needed.
> - Talent: review-talent@talented.sg
> - Company: review-company@talented.sg
> - Agency: review-agency@talented.sg
>
> The review accounts see sample castings and people only, so that you don't meet real users.
>
> TRY IT AS TALENT: Castings tab > "App review sample casting" > Apply. Then open Inbox to read and answer a message.
> TRY IT AS A COMPANY: Castings tab > "App review sample casting" > applicants > shortlist someone.
>
> USER-GENERATED CONTENT (guideline 1.2):
> - Filter: messages that ask for money, or to move to another app to pay, are held until a moderator has read them. To see it, send "please pay a $100 deposit" as the company.
> - Report: long-press a message, or use the "..." menu in a conversation.
> - Block: the same "..." menu.
> - Reports are read by a person within 24 hours. Contact: support@talented.sg
>
> ACCOUNT DELETION (5.1.1(v)): Account > Delete account. It finishes after a 14-day period in which the person can change their mind.
>
> PAYMENTS: nothing is sold in the app. talented doesn't handle payments for work.
>
> BUSINESSES are checked by hand before they can post or message, so please use the company account provided and don't create a new one.

## Review accounts

Three real production accounts share one fixed sign-in code. They're kept apart from everyone else: reviewers see only the sample casting and each other, and real users never see them, on the website either.

**Do steps 1 to 4 before you turn the code on,** because it only works on accounts that already exist.

1. Run `terraform apply` (RUNBOOK step 4), so that mail to the three addresses is forwarded to your inbox.
2. In the app, sign up once with each address, using the emailed code. You can use the app on production, or `app.talented.sg`.

   | Email | Sign up as |
   |---|---|
   | review-talent@talented.sg | Talent, "Review Talent". Add 3 photos and turn on "Open to representation" |
   | review-company@talented.sg | Company, "App Review (talented)", UEN `T00LL0001A` |
   | review-agency@talented.sg | Agency, "App Review Agency (talented)", UEN `T00LL0002A` |

   Those two UENs are placeholders: they have the right shape, but belong to nobody. The ACRA check will say "not found", which is expected.
3. In the admin page, verify both organisations with the note "Store review account".
4. As the company, post "App review sample casting", open to everyone, closing 60 days ahead. Then apply to it as the talent, and send the talent a message and a callback invite as the company, so that reviewers find something to look at.
5. **Turn the code on.** In `infra/terraform.tfvars`, set the last day it should work. Allow time for a second try:

   ```hcl
   review_until = { production = "2027-02-10" }
   ```

   ```bash
   terraform apply
   ```

   Then redeploy, so that the API reads the new setting: on GitHub, open Actions › Deploy › the latest run › Re-run all jobs.

6. Read the code, and put it in both stores' review notes in place of CODE:

   ```bash
   terraform output -raw review_code
   ```

7. Try it yourself with all three accounts. No email should arrive.

**While it's on:** each use is in the admin page's audit log as `auth.review_code`. If a reviewer deletes an account to test that, it's removed 14 days later; sign in and choose "Keep my account" once the review is over.

**Once both apps are approved:** delete the `review_until` line, run `terraform apply`, and redeploy as in step 5. If you forget, the code stops on its date. Every app update is reviewed again, so set a new date before you submit one; if the line was removed, you get a new code to put in the notes.

**One gap for reviewers to run into:** the agency account's roster is empty, because the app has no way yet for an agency to add talent. See the note in ROADMAP Phase C.

## If they reject it

Send me the exact message. The likeliest reasons are not being able to sign in, wanting to see reporting and blocking (the notes above say where), and asking whether paid features exist outside the app (none do at launch).
