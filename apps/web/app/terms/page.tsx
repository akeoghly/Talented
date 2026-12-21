import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_PATHS } from '@talented/core';
import { LegalPage, Mail, WhoWeAre } from '../legal';

export const metadata: Metadata = { title: 'Terms of service', description: 'The agreement between you and talented.' };

export default function Terms() {
  return (
    <LegalPage title="Terms of service">
      <div className="summary">
        <p><strong>In short:</strong> talented connects talent, agencies and companies for paid advertising work in Singapore. You must be 18 or over.
          Talent never pay. Businesses are checked against ACRA. Bookings, fees and contracts are between the people who make them, not with talented.
          Follow the <Link href={LEGAL_PATHS.guidelines}>community guidelines</Link> or we may suspend your account.</p>
      </div>

      <h2>1. Who we are</h2>
      <WhoWeAre />
      <p>These terms are an agreement between you and us when you use the talented apps or this website (together, “talented”).
        The <Link href={LEGAL_PATHS.privacy}>privacy notice</Link>, the <Link href={LEGAL_PATHS.guidelines}>community guidelines</Link> and
        the <Link href={LEGAL_PATHS.noFees}>no-fees rule</Link> are part of them. When you create a profile or an organisation, you agree to the version
        dated above.</p>

      <h2>2. Accounts</h2>
      <ul>
        <li>You must be 18 or over, and able to enter a contract in Singapore.</li>
        <li>Sign-in is by a code sent to your email. Keep your inbox secure; anyone with access to it can sign in as you.</li>
        <li>Give accurate details and keep them up to date. One person, one account.</li>
        <li>If you set up an agency or company, you confirm you’re allowed to act for it. It must be registered in Singapore with a UEN we can check.
          Until it’s verified you can look around but not post castings or message talent.</li>
      </ul>

      <h2>3. What talented does, and doesn’t do</h2>
      <p>talented is a place to post castings, apply, submit talent, message and arrange callbacks. We are not an employment agency, a talent agency, or a party to any
        booking. We don’t employ talent, guarantee work, set fees or collect payments. Any agreement to work, including the fee, usage and cancellation terms, is directly
        between the talent (or their agency) and the business that books them.</p>
      <p>We check businesses against ACRA records and review reported and flagged content, but we can’t check everything that people post or promise.
        Use your own judgement before you travel, sign or share personal details.</p>

      <h2>4. Your content</h2>
      <p>You keep ownership of the photos, text and links you add. You give us a non-exclusive, worldwide, royalty-free licence to host, copy, resize and show that content
        on talented, only to run the service, for as long as it’s on talented (and for a short time afterwards in backups). You confirm you have the right to post it,
        including permission from any photographer and from anyone else who appears in it.</p>
      <p>Talent packages and casting materials shared through talented are confidential to the people they’re shared with. Don’t publish them.</p>

      <h2>5. Rules</h2>
      <p>Follow the community guidelines and the law. In particular, don’t: ask talent for money; post fake castings or profiles; harass anyone; post sexual content or
        anything involving under-18s; scrape, copy or resell data from talented; try to break or overload talented or get around its security; or use another person’s account.</p>

      <h2>6. Paid plans for businesses</h2>
      <p>Talent accounts are free. Agencies and companies may later be offered paid plans; their price, billing period and cancellation terms will be shown before you
        buy and form part of these terms. Nothing on talented is charged without you choosing it.</p>

      <h2>7. Suspension and closing your account</h2>
      <p>You can delete your account at any time in the app’s account settings. Deletion takes effect after 14 days, which you can cancel.</p>
      <p>We may remove content, hold messages, or suspend or close an account that breaks these terms, puts others at risk, or is required by law. We’ll tell you why
        unless the law or someone’s safety prevents it, and you can ask us to look again by replying to our email.</p>
      <p>We may change or stop parts of talented. If we stop the whole service, we’ll give you at least 30 days’ notice and a way to download your data.</p>

      <h2>8. Liability</h2>
      <p>We provide talented with reasonable care and skill, but “as available”: it may sometimes be down or have errors. We aren’t responsible for what other people
        post, say or do, for bookings, payments or disputes between users, or for losses we couldn’t reasonably foresee.</p>
      <p>For business users, our total liability to you under these terms in any 12 months is limited to the greater of the amount you paid us in that period and SGD 100.</p>
      <p>Nothing in these terms limits liability for death or personal injury caused by negligence, for fraud, or for anything else that can’t be limited by law,
        and nothing takes away rights you have as a consumer.</p>

      <h2>9. Changes to these terms</h2>
      <p>If we change these terms in a way that matters, we’ll tell you in the app or by email at least 14 days before the change, and ask you to agree to the new version
        next time you use talented. If you don’t agree, you can delete your account.</p>

      <h2>10. Law and disputes</h2>
      <p>These terms are governed by the laws of Singapore, and the courts of Singapore deal with any dispute, unless the law where you live gives you the right to bring a
        claim there. Please contact us first at <Mail to="support" />: most problems are quicker to fix that way.</p>

      <h2>11. Contact</h2>
      <p>Questions about these terms: <Mail to="support" />. Personal data: <Mail to="dpo" />. Security issues: <Mail to="security" />.</p>
    </LegalPage>
  );
}
