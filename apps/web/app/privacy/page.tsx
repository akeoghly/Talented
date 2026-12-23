import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_PATHS } from '@talented/core';
import { LegalPage, Mail, WhoWeAre } from '../legal';

export const metadata: Metadata = { title: 'Privacy notice', description: 'What personal data talented collects, why, who sees it and how long it is kept.' };

/** Keep in step with docs/SECURITY.md §5 and apps/api/src/maintenance.ts. */
const RETENTION: Array<[string, string]> = [
  ['Account, profile and photos', 'Until you delete your account (14 days after you ask, so you can change your mind)'],
  ['Applications and their history', '24 months after the casting closes, then anonymised'],
  ['Messages and callback invites', '24 months after the last message in the conversation'],
  ['Reported and held content', '24 months after the moderation decision'],
  ['Notifications', '90 days'],
  ['Talent packages sent to clients', '30 days after the link expires'],
  ['Sign-in codes', '10 minutes'],
  ['Signed-in devices', 'Until you sign out, after 30 days without use, or 90 days at most; then deleted 30 days later'],
  ['Business verification records', 'While the organisation has an account, plus 2 years'],
  ['Security audit log', '2 years'],
  ['Server logs and error reports', '30 days'],
  ['Encrypted backups', '30 days'],
];

const PROCESSORS: Array<[string, string, string]> = [
  ['Google Cloud', 'Runs the talented servers and stores logs', 'Singapore'],
  ['Neon', 'Hosts the database', 'Singapore (on Amazon Web Services)'],
  ['Cloudflare', 'Protects and speeds up the website, stores photos and backups, forwards email to us', 'Asia-Pacific storage; global network'],
  ['Resend', 'Sends sign-in codes and notification emails', 'Japan (on Amazon Web Services); company in the US'],
  ['Expo', 'Passes push notifications to Apple and Google', 'United States'],
  ['Apple and Google', 'Deliver push notifications to your phone (Apple Push Notification service, Firebase Cloud Messaging)', 'United States'],
  ['Sentry', 'Collects crash and error reports, with personal details removed before they leave your device or our servers', 'Germany (EU)'],
];

export default function Privacy() {
  return (
    <LegalPage title="Privacy notice">
      <div className="summary">
        <p><strong>In short:</strong> we collect what’s needed to run castings: your email, name, profile, photos, applications and messages. Verified agencies and
          companies see talent profiles; nobody else does. We don’t sell data, show ads or track you across other apps. You can download or delete your data in the app
          at any time.</p>
      </div>

      <h2>Who is responsible for your data</h2>
      <WhoWeAre />
      <p>We are the organisation responsible for your personal data under Singapore’s Personal Data Protection Act 2012 (PDPA) and, because we are based in the UK,
        the UK General Data Protection Regulation (UK GDPR). Our Data Protection Officer can be reached at <Mail to="dpo" />.</p>

      <h2>What we collect</h2>
      <h3>From you</h3>
      <ul>
        <li><strong>Everyone:</strong> email address, name, and which kind of account you have.</li>
        <li><strong>Talent:</strong> date of birth (we check you’re 18 or over, then keep only the year), playing age, height, languages, area you’re based in, the kinds of work you do,
          a short bio if you write one, photos, links to self-tapes, availability calendar and agency.</li>
        <li><strong>Agencies and companies:</strong> organisation name and UEN, the people on your team, castings, talent rosters and packages.</li>
        <li><strong>Using talented:</strong> applications, submissions, messages, callback invites, reports and blocks.</li>
      </ul>
      <h3>Automatically</h3>
      <ul>
        <li>Your IP address, approximate location (city and country, from our network provider) and device type, when you ask for a sign-in code: we put these in the email
          so you can spot a sign-in that wasn’t you, and use them to stop abuse.</li>
        <li>A push notification token, if you allow notifications.</li>
        <li>Server logs (address, time, page requested, errors) and crash reports, to keep talented working and secure. We strip names, emails, tokens and message text from
          crash reports.</li>
      </ul>
      <p>We don’t use advertising or analytics trackers, and the website sets only the cookies needed to keep you signed in.</p>
      <h3>From others</h3>
      <ul>
        <li>Your agency may add or update your talent profile and apply for you.</li>
        <li>We look up organisations’ UENs in ACRA’s public records (through data.gov.sg) to verify them.</li>
      </ul>

      <h2>Why we use it</h2>
      <table>
        <thead><tr><th>Purpose</th><th>UK GDPR lawful basis</th></tr></thead>
        <tbody>
          <tr><td>Running your account, castings, applications, messages and notifications</td><td>Contract: to provide the service you signed up for</td></tr>
          <tr><td>Checking ages and businesses, holding suspicious messages, handling reports, preventing scams and keeping talented secure</td><td>Legitimate interests: keeping users safe; and legal obligation where it applies</td></tr>
          <tr><td>Showing talent in Scout search to verified businesses who aren’t yet in touch with you</td><td>Consent: off until you turn it on, and you can turn it off at any time</td></tr>
          <tr><td>Emails about changes to these terms or the service</td><td>Contract and legitimate interests</td></tr>
          <tr><td>Keeping records required by law and handling legal claims</td><td>Legal obligation and legitimate interests</td></tr>
        </tbody>
      </table>
      <p>Under the PDPA we rely on your consent when you create an account (which you can withdraw by deleting it), and on the business improvement and legitimate interests
        exceptions for safety and security work. We don’t use your data for automated decisions that have legal or similarly significant effects on you.</p>

      <h2>Who can see it</h2>
      <ul>
        <li><strong>Verified agencies and companies</strong> see talent profiles and photos when you apply, when your agency submits you, or (with Scout turned on) in search.
          They never see your email address or date of birth.</li>
        <li><strong>Your agency</strong> sees your profile, applications and calendar.</li>
        <li><strong>Clients of an agency</strong> see only what the agency chooses to put in a package link, until the link expires.</li>
        <li><strong>People in a conversation</strong> see its messages.</li>
        <li><strong>Our moderators</strong> see reported and held content, and verification records.</li>
        <li><strong>Service providers</strong> who process data for us under contract, listed below.</li>
        <li><strong>Authorities</strong> when the law requires it, or to protect someone from serious harm.</li>
      </ul>
      <p>We never sell your personal data or share it for advertising.</p>

      <h2>Service providers and transfers</h2>
      <table>
        <thead><tr><th>Provider</th><th>What they do</th><th>Where</th></tr></thead>
        <tbody>{PROCESSORS.map(([who, what, where]) => <tr key={who}><td>{who}</td><td>{what}</td><td>{where}</td></tr>)}</tbody>
      </table>
      <p>Your data is mainly stored in Singapore. Where a provider handles it in another country, we make sure it is protected to a standard comparable to the PDPA and
        UK GDPR, using the provider’s data processing terms and standard contractual clauses (or the UK International Data Transfer Addendum).</p>

      <h2>How long we keep it</h2>
      <table>
        <thead><tr><th>Data</th><th>Kept for</th></tr></thead>
        <tbody>{RETENTION.map(([what, how]) => <tr key={what}><td>{what}</td><td>{how}</td></tr>)}</tbody>
      </table>
      <p>When you delete your account, messages you sent show as “Message deleted” to the other people in the conversation, and your applications are deleted.
        {' '}<Link href="/delete-account">How to delete your account</Link>.</p>

      <h2>How we protect it</h2>
      <p>Data is encrypted in transit and at rest. Sign-in uses one-time codes, sessions can be ended from any device, photos are served through short-lived private links,
        and admin access needs two-factor authentication. If a breach affects your data in a way that could cause you significant harm, we’ll tell you and the regulators
        (the PDPC and the UK Information Commissioner’s Office) as the law requires.</p>

      <h2>Your rights</h2>
      <ul>
        <li><strong>Access and portability:</strong> download a copy of your data in the app (Account → Download my data), or ask us.</li>
        <li><strong>Correction:</strong> edit your profile in the app, or ask us to correct anything else.</li>
        <li><strong>Deletion:</strong> delete your account in the app (Account → Delete account).</li>
        <li><strong>Withdraw consent:</strong> turn Scout off, turn notifications off, or delete your account.</li>
        <li><strong>Object or restrict:</strong> ask us to stop or limit a use of your data based on legitimate interests.</li>
      </ul>
      <p>Email <Mail to="dpo" /> for anything you can’t do in the app. We reply within 30 days. If you’re unhappy with our answer you can complain to Singapore’s
        Personal Data Protection Commission (pdpc.gov.sg) or the UK Information Commissioner’s Office (ico.org.uk).</p>

      <h2>Age</h2>
      <p>talented is only for people aged 18 or over. If we learn that someone under 18 has an account, we delete it.</p>

      <h2>Changes</h2>
      <p>We’ll update the date at the top when this notice changes, and tell you in the app or by email before any change that matters. See also the
        {' '}<Link href={LEGAL_PATHS.terms}>terms of service</Link>.</p>
    </LegalPage>
  );
}
