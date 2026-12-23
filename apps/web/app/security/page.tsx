import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_PATHS } from '@talented/core';
import { LegalPage, Mail } from '../legal';

export const metadata: Metadata = { title: 'Report a security problem', description: 'How to tell talented about a security problem, and what we promise in return.' };

/** Keep in step with /.well-known/security.txt and docs/SECURITY.md §4.18. */
export default function Security() {
  return (
    <LegalPage title="Report a security problem">
      <div className="summary">
        <p><strong>Found a way into something you shouldn’t be able to reach?</strong> Email <Mail to="security" />. We read every report, reply within 2 working
          days, and won’t take legal action over research that follows this page.</p>
      </div>
      <p>This page is for security problems in talented itself. If a person or business on talented worries you, use <strong>Report</strong> in the app, or see{' '}
        <Link href={LEGAL_PATHS.noFees}>what a scam looks like</Link>. If you think someone is using your account, choose “This wasn’t me” in the sign-in email, or
        write to <Mail to="support" />.</p>

      <h2>What to send</h2>
      <ul>
        <li>What the problem is, and what someone could do with it.</li>
        <li>The steps to see it, with the web address or app version.</li>
        <li>How you’d like to be named if we thank you publicly, or that you’d rather not be.</li>
      </ul>
      <p>Please don’t email other people’s personal data. If you came across any, say so and describe it; we’ll ask if we need more.</p>

      <h2>What’s covered</h2>
      <ul>
        <li>talented.sg, app.talented.sg, api.talented.sg and admin.talented.sg.</li>
        <li>The talented apps for iPhone and Android.</li>
      </ul>
      <p>Our service providers’ own systems (such as Google Cloud, Cloudflare or Resend) have their own reporting pages.</p>

      <h2>Please don’t</h2>
      <ul>
        <li>Look at, change or keep other people’s data. Use accounts you made yourself, and stop as soon as you’ve shown the problem.</li>
        <li>Slow the service down or take it offline, or send large volumes of automated requests.</li>
        <li>Send spam, phish or trick our users or team, or post castings or messages that real people would see.</li>
        <li>Tell others about the problem before it’s fixed, or before 90 days have passed, whichever comes first.</li>
      </ul>

      <h2>What we promise</h2>
      <ul>
        <li><strong>A reply within 2 working days</strong>, from a person.</li>
        <li><strong>An honest answer within 10 working days</strong>: whether we agree it’s a problem, how serious we think it is, and when we expect to fix it.</li>
        <li><strong>To tell you when it’s fixed</strong>, and to thank you by name here if you’d like that.</li>
      </ul>
      <p>We’re a small team and don’t pay rewards at the moment.</p>

      <h2>Safe harbour</h2>
      <p>If you act in good faith and follow this page, we consider your research authorised. We won’t bring a legal claim against you for it or ask the police to
        investigate it, and if someone else does, we’ll say that you had our permission. We can’t give permission on behalf of anyone else, and this doesn’t allow
        breaking the law. If you’re not sure whether something is all right, ask us first.</p>
    </LegalPage>
  );
}
