# Incident plan

What to do when something goes wrong with security or safety (SECURITY.md §4.17). You're on call; alerts reach your phone. For anything SEV1 or SEV2, **stop the harm first, then open a session with Claude** and say what you see.

The legal deadlines below come from my knowledge of the PDPA and UK GDPR, not from a lawyer. Have one confirm them when you can.

## How serious is it?

| Level | Means | Examples | Act within |
|---|---|---|---|
| **SEV1** | Personal data exposed, people at risk, or talented is down | A database copy is public; a scam agency has met or charged talent | 1 hour |
| **SEV2** | A protection has failed, with no known harm | A leaked key; a scammer was verified and caught early | The same day |
| **SEV3** | Something odd | A spike alert; a security report from a researcher | 2 working days |

## The steps, every time

1. **Start a log.** Open a note and write each thing you see and do, with the time. You'll need it for the regulators.
2. **Contain** it, with the actions in the next section.
3. **Keep the evidence.** Before you clean anything up, make a branch in Neon (production project › Branches › New branch, named `incident-YYYY-MM-DD`) and export the logs from Google Cloud Logging. Logs are deleted after 30 days.
4. **Assess:** what data, whose, how many people, and can it hurt them?
5. **Notify** (see "Who must be told").
6. **Recover,** and check that the hole is closed.
7. **Write it up within 5 working days:** what happened, why, what changes. Add a line to the log at the end of this page.

## Containment

| To | Do this |
|---|---|
| Stop an organisation | Admin page › Organisations › **Suspend**. Its castings close, its people are signed out, and everyone in contact with it gets a warning, at once |
| Stop one person | Admin page › the report about them, or their held message › **Suspend** |
| Sign everyone out | Neon › SQL editor, query 4 below |
| Replace a leaked key | RUNBOOK "Rotating secrets" |
| Undo a bad release | RUNBOOK "Rolling back" |
| Take talented offline | The two commands below. People see an error until you undo it |

Take the API offline, using your production project id:

```bash
gcloud run services remove-iam-policy-binding api --member=allUsers --role=roles/run.invoker --region asia-southeast1 --project talented-prod-XXXX
```

Bring it back:

```bash
gcloud run services add-iam-policy-binding api --member=allUsers --role=roles/run.invoker --region asia-southeast1 --project talented-prod-XXXX
```

## Queries for Neon's SQL editor

Replace `ORG_ID` with the organisation's id, which the admin audit log shows. Queries 1 to 3 only read. All four were tested on a copy with demo data on 23 Dec 2026.

**1. How many people did this organisation reach?**

```sql
select o.name, count(distinct t.id) as conversations, count(distinct p.id) as people
from orgs o join users m on m.org_id = o.id
join threads t on t.participant_ids ? m.id
join lateral jsonb_array_elements_text(t.participant_ids) p(id) on true
join users u on u.id = p.id and u.org_id is distinct from o.id
where o.id = 'ORG_ID' group by o.name;
```

**2. Who are the talent, and who agreed to meet them?** (people with a confirmed meeting come first: phone or email these today)

```sql
select u.name, u.email, max(msg.created_at) as last_message,
  count(msg.id) filter (where s.org_id = o.id) as messages_from_them,
  bool_or(msg.kind = 'callback_invite' and msg.invite->>'state' = 'confirmed') as confirmed_a_meeting
from orgs o join users m on m.org_id = o.id
join threads t on t.participant_ids ? m.id
join lateral jsonb_array_elements_text(t.participant_ids) p(id) on true
join users u on u.id = p.id and u.org_id is null
left join messages msg on msg.thread_id = t.id left join users s on s.id = msg.sender_id
where o.id = 'ORG_ID' and u.status = 'active'
group by u.name, u.email order by confirmed_a_meeting desc, messages_from_them desc;
```

**3. What did they say?**

```sql
select msg.created_at, u.name as sender, msg.held, msg.review, msg.body
from messages msg join users u on u.id = msg.sender_id
where u.org_id = 'ORG_ID' order by msg.created_at;
```

**4. Sign everyone out** (this changes data: people must sign in again, and only 100 sign-in emails a day are free)

```sql
update sessions set revoked_at = now(), revoked_reason = 'incident' where revoked_at is null;
update admin_sessions set revoked_at = now() where revoked_at is null;
```

Reading private messages is only for investigating an incident or a report. Write in your log that you did it, and why: the SQL editor doesn't record it in talented's audit log.

## Who must be told

| Who | When | Deadline |
|---|---|---|
| **PDPC** (Singapore) | A data breach likely to cause significant harm, **or** affecting 500 or more people | **3 calendar days** after you decide it's notifiable. You have up to 30 days to assess, but don't wait |
| **ICO** (UK) | A personal data breach, unless it's unlikely to put people at risk | **72 hours** after you become aware |
| **The people affected** | Significant or high risk to them | As soon as you can |
| **Police** | Money taken, threats, or someone in danger | At once: 999 in an emergency, ScamShield 1799 for scams |

A scammer who only used talented as intended (messages, castings) isn't automatically a data breach. If they collected talent's personal details under false pretences, treat it as one and assess it.

Report online at pdpc.gov.sg and ico.org.uk; both have a form for data breaches. If you haven't got all the facts, report on time and say what's still to come.

## Templates

Fill in the parts in CAPITALS. Send from `support@talented.sg` or `dpo@talented.sg`. For more than about 50 people, send in batches with everyone in **BCC**, so that they don't see each other's addresses.

### To talent who were in contact with a scam agency

> **Subject: Please don't pay or meet AGENCY NAME**
>
> Hi,
>
> On DATE we suspended AGENCY NAME from talented because REASON, FOR EXAMPLE: it asked people for money to be put forward for work. Our records show you had a conversation with them.
>
> **Please don't meet them, pay them or send them documents**, on talented or anywhere else, including WhatsApp and Telegram.
>
> If you've already:
> - **paid them:** call your bank now, then report it to the police (ScamShield helpline 1799). Reply to this email and we'll give you a copy of the conversation as evidence.
> - **sent an ID or bank details:** tell your bank, and reply to us.
> - **agreed to meet:** please don't go. If you feel unsafe, call 999.
>
> They could see the profile and photos you applied with. They couldn't see your email address or date of birth unless you gave them yourself.
>
> We checked this agency before letting it post, and that check wasn't good enough. WHAT WE'RE CHANGING. I'm sorry.
>
> NAME, talented

### To people affected by a data breach

> **Subject: Your talented account: what happened and what to do**
>
> Hi,
>
> On DATE, WHAT HAPPENED IN ONE SENTENCE. The information involved was: LIST, FOR EXAMPLE name, email address, profile and messages. It did **not** include LIST. talented has no passwords or card details, so none were involved.
>
> **What this could mean for you:** FOR EXAMPLE, someone could write to you pretending to be talented or an agency.
>
> **What to do:** ACTIONS. talented will never ask for your sign-in code, money or NRIC number.
>
> **What we've done:** ACTIONS AND DATES. We've told the PDPC / ICO.
>
> Questions: reply here, or write to dpo@talented.sg. You can also complain to the PDPC (pdpc.gov.sg) or the ICO (ico.org.uk).
>
> NAME, Data Protection Officer, talented

### To the PDPC or ICO

Have these ready before you open the form:

1. Who we are: Maak, company number NUMBER; product: talented (talented.sg); DPO name and `dpo@talented.sg`.
2. When it happened, when we found out, how, and when we decided it was notifiable.
3. What happened, and the cause as far as we know.
4. The kinds of personal data, and how many people (Singapore, UK, elsewhere).
5. The harm it could cause.
6. What we've done to contain it, and what we're doing to stop it happening again.
7. Whether and when we told the people affected, or why not.
8. If it's late: why.

### To someone who reported a security problem

> Hi NAME,
>
> Thank you for telling us about this. I've read your report and we're looking into it now. I'll write again by DATE, WITHIN 10 WORKING DAYS, to say whether we agree, how serious we think it is, and when we'll fix it.
>
> Please keep it between us until then. If you came across anyone's personal data, please delete it and tell me what it was.
>
> NAME, talented

## Walk-through (30 minutes, before launch)

**The scenario.** On Friday at 7 pm, "Lumen Casting Pte Ltd" asks to be verified. The UEN is real, and the name matches. You approve it. By Sunday it has messaged 200 talent. At 9 am a talent reports: "They want a S$150 deposit for the shoot, and to meet at a flat in Geylang tonight."

Do this on staging with me. I'll play the scammer and the talent.

| Minutes | You | Check |
|---|---|---|
| 0–5 | Find the report in the admin page. Decide the level | SEV1: someone may be at risk tonight |
| 5–8 | Suspend the organisation | The admin audit log says how many people were warned |
| 8–12 | Look at the talent's phone | The warning shows; confirming the meeting is refused |
| 12–17 | Run queries 1 and 2 on staging | You have the list, with confirmed meetings first |
| 17–22 | Fill in the talent email. Who gets a phone call instead? | You can send it within the hour |
| 22–26 | Is this for the PDPC or the ICO? Work it out aloud from the table | You can say why |
| 26–30 | What in our checks let them in? What would have caught it? | One change written down |

**What I found by walking through it alone on 23 Dec 2026:** suspending an organisation didn't warn anyone. Talent could go on writing to it, and could even confirm a meeting and be given the address. All of that is fixed and tested. Two weaknesses remain for you to judge:

- **A real UEN proves the company exists, not that the person works there.** Before you approve, check that their email is on the company's own domain, or phone the number on its website, not one they give you.
- **Emailing 200 people** is a manual job, done in batches from your mailbox.

## Incident log

| Date | Level | What happened | Told whom, when | Write-up |
|---|---|---|---|---|
| | | | | |
