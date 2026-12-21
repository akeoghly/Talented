import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_PATHS } from '@talented/core';
import { LegalPage, Mail } from '../legal';

export const metadata: Metadata = { title: 'Community guidelines', description: 'How everyone on talented is expected to behave.' };

export default function Guidelines() {
  return (
    <LegalPage title="Community guidelines">
      <p>talented works when talent can trust the castings and businesses can trust the profiles. These rules apply to everyone: talent, agencies and companies.
        They form part of the <Link href={LEGAL_PATHS.terms}>terms of service</Link>.</p>

      <h2>Everyone</h2>
      <ul>
        <li><strong>Be who you say you are.</strong> Use your real name, your own photos and an email you control. One account per person.</li>
        <li><strong>Be 18 or over.</strong> talented is for adults only. Never post or submit anyone under 18.</li>
        <li><strong>Keep it professional.</strong> No harassment, threats, hate, sexual messages or pressure to meet outside a proper casting.</li>
        <li><strong>No money from talent.</strong> See <Link href={LEGAL_PATHS.noFees}>No fees, ever</Link>.</li>
        <li><strong>Respect privacy.</strong> Don’t copy, share or save other people’s photos or details outside talented, except to cast or book them.</li>
        <li><strong>Don’t get around the safety checks.</strong> No sharing phone numbers or chat handles to avoid message review, no new accounts after a suspension.</li>
      </ul>

      <h2>Agencies and companies</h2>
      <ul>
        <li><strong>Post real, paid work.</strong> Each casting needs a fee (or a clear rate), shoot dates and the usage: media, territory and how long.</li>
        <li><strong>Be honest about the brief.</strong> Say up front if the work involves swimwear, lingerie, partial nudity, alcohol, stunts or anything risky.
          Nudity and sexual content aren’t allowed on talented at all.</li>
        <li><strong>Hold castings in safe places.</strong> Callbacks and fittings happen at a studio or office, during working hours, never at a private home or hotel room.</li>
        <li><strong>Agencies post for real clients</strong> and only submit talent they represent, with the talent’s agreement.</li>
        <li><strong>Pay as agreed</strong>, on the terms in the casting. Disputes about pay are between you and the talent or agency, but we act on repeated reports.</li>
        <li><strong>Follow the law,</strong> including Singapore’s employment, advertising and personal data laws (PDPA). Use talent data only to cast and book.</li>
      </ul>

      <h2>Talent</h2>
      <ul>
        <li>Apply only for roles you can do on the dates given, and keep your calendar and profile up to date.</li>
        <li>If you’re represented, your agency can see and manage your applications. Tell your agency before you leave it.</li>
        <li>Turn up to bookings you’ve accepted, or tell the booker as early as you can.</li>
      </ul>

      <h2>When something’s wrong</h2>
      <p>Use <strong>Report</strong> on any profile, casting or message, or <strong>Block</strong> to stop someone contacting you. A person reviews every report.
        We may hold messages for review, remove content, and warn, suspend or close accounts that break these rules, and we tell you if we act on your account.
        If you disagree with a decision, reply to our email or write to <Mail to="support" />.</p>
      <p>If you’re in danger, call 999. To report a security problem with talented itself, email <Mail to="security" />.</p>
    </LegalPage>
  );
}
