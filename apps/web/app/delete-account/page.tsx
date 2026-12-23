import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL_PATHS } from '@talented/core';
import { APP_URL } from '@/lib/api';
import { LegalPage, Mail } from '../legal';

export const metadata: Metadata = { title: 'Delete your account', description: 'How to delete your talented account and what happens to your data.' };

/** Google Play asks for this page (docs/STORE.md). Keep in step with apps/api/src/routes/account.ts and the privacy notice. */
export default function DeleteAccount() {
  return (
    <LegalPage title="Delete your talented account">
      <h2>In the app, or on the web</h2>
      <ol>
        <li>Open the talented app, or go to <a href={APP_URL}>the web version</a> if you no longer have the app.</li>
        <li>Sign in with your email address.</li>
        <li>Open <strong>Account</strong> and choose <strong>Delete account</strong>.</li>
      </ol>
      <h2>Can’t sign in?</h2>
      <p>Email <Mail to="dpo" /> from the address on your account. We’ll check it’s you and delete it for you, within 30 days.</p>
      <h2>What happens then</h2>
      <ul>
        <li><strong>Straight away:</strong> you’re signed out on your other devices, and notifications stop.</li>
        <li><strong>For 14 days:</strong> nothing is deleted yet, in case you change your mind. To keep your account, open <strong>Account</strong> again and cancel.</li>
        <li><strong>After 14 days:</strong> your name, email, profile, photos, calendar and applications are deleted. Messages you sent show as “Message deleted” to the other person.</li>
        <li><strong>Encrypted backups</strong> are gone 30 days after that. Security records are kept for 2 years.</li>
      </ul>
      <p>You can download a copy of your data first: <strong>Account</strong>, then <strong>Download my data</strong>. The{' '}
        <Link href={LEGAL_PATHS.privacy}>privacy notice</Link> has the full list of what we keep and for how long.</p>
    </LegalPage>
  );
}
