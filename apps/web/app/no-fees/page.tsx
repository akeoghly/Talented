import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_PATHS } from '@talented/core';
import { LegalPage, Mail } from '../legal';

export const metadata: Metadata = { title: 'No fees, ever', description: 'Talent never pay to join, apply or be submitted on talented.' };

export default function NoFees() {
  return (
    <LegalPage title="Talent never pay. Ever.">
      <div className="summary">
        <p><strong>Nobody on talented may ask talent for money.</strong> Not to apply, not to be put forward, not for a portfolio, photo shoot, course,
          “registration”, “admin fee” or “deposit”. Talent accounts are free, with every feature, for good.</p>
      </div>
      <h2>How talented makes money</h2>
      <p>Agencies and companies can pay for extra tools, such as more active castings or a bigger roster. They never pay to reach you, and you never pay
        to reach them. talented doesn’t take a cut of your fee: you’re paid by the agency or company that books you, as agreed with them.</p>
      <h2>What a scam usually looks like</h2>
      <ul>
        <li>A fee to “secure the role”, join an agency, or cover a test shoot or portfolio.</li>
        <li>A request to move to WhatsApp or Telegram before any casting details are shared.</li>
        <li>A casting with no fee, dates or usage, or a fee that seems far too high for the work.</li>
        <li>Requests for your NRIC number, bank login or one-time passwords. talented never asks for these and nor should anyone else.</li>
      </ul>
      <p>talented holds messages that look like requests for money until a moderator checks them, and every business is checked against ACRA records before it can post.
        That lowers the risk, but can’t remove it.</p>
      <h2>If someone asks you to pay</h2>
      <p>Don’t pay. Use <strong>Report</strong> on the message, casting or profile, or email <Mail to="support" />. We look at reports every day and suspend
        accounts that ask talent for money. If you’ve already paid, also call the police on 1800 255 0000 or report at the ScamShield helpline 1799.</p>
      <p>See also the <Link href={LEGAL_PATHS.guidelines}>community guidelines</Link>.</p>
    </LegalPage>
  );
}
