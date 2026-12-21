import type { Metadata } from 'next';
import { endAllSessions } from './actions';

export const metadata: Metadata = { title: 'This wasn’t me', robots: { index: false, follow: false } };

/**
 * Opened from the sign-in code email. Nothing happens until the person presses the
 * button, so a mail scanner that opens every link can't sign anyone out.
 */
export default async function NotMePage({ searchParams }: { searchParams: Promise<{ t?: string; result?: string }> }) {
  const { t, result } = await searchParams;
  return (
    <main className="page" style={{ paddingTop: 80 }}>
      <span className="word">Talented</span>
      {result === 'done' ? (
        <>
          <h1>You’re signed out everywhere</h1>
          <p className="muted">We cancelled the code and ended every session on your account. Nobody can sign in without a new code sent to your inbox.</p>
          <p className="muted">If you keep getting codes you didn’t ask for, tell us at <a href="mailto:security@talented.sg">security@talented.sg</a>.</p>
        </>
      ) : result === 'expired' ? (
        <>
          <h1>This link has expired</h1>
          <p className="muted">Links in sign-in emails work for 7 days. Sign in to talented and use Sign out everywhere in your account settings instead.</p>
        </>
      ) : result === 'error' ? (
        <>
          <h1>That didn’t work</h1>
          <p className="muted">talented is unreachable right now. Try the link again in a minute.</p>
        </>
      ) : t ? (
        <>
          <h1>Didn’t ask for a code?</h1>
          <p className="muted">Someone typed your email address into talented. They can’t sign in without the code from your inbox, so your account is safe.</p>
          <p className="muted">To be sure, we can cancel that code and sign you out on every device.</p>
          <form action={endAllSessions} style={{ marginTop: 24 }}>
            <input type="hidden" name="t" value={t} />
            <button type="submit" className="btn btn-primary">Sign me out everywhere</button>
          </form>
        </>
      ) : (
        <>
          <h1>This link isn’t complete</h1>
          <p className="muted">Open the link straight from the sign-in email.</p>
        </>
      )}
    </main>
  );
}
