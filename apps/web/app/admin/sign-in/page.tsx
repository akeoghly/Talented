import { flashMessage } from '@/lib/admin';
import { requestCode, verify } from '../actions';

export default async function AdminSignIn({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const error = await flashMessage(q.error);
  const codeStep = q.step === 'code' && q.email;
  return (
    <main className="adm-auth">
      <h1>talented admin</h1>
      <p className="adm-muted">For the talented operator only. Every action here is recorded.</p>
      {q.expired ? <p className="adm-msg err">Your admin session ended. Sign in again.</p> : null}
      {error ? <p className="adm-msg err" role="alert">{error}</p> : null}
      {codeStep ? (
        <form action={verify}>
          <input type="hidden" name="email" value={q.email} />
          <p className="adm-muted">If {q.email} is an admin, a 6-digit code is on its way.</p>
          <label htmlFor="code">Email code</label>
          <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
          <label htmlFor="totp">Authenticator code</label>
          <input id="totp" name="totp" inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="Leave empty the first time" />
          <button className="go" type="submit">Sign in</button>
        </form>
      ) : (
        <form action={requestCode}>
          <label htmlFor="email">Admin email</label>
          <input id="email" name="email" type="email" autoComplete="email" required />
          <button className="go" type="submit">Send code</button>
        </form>
      )}
    </main>
  );
}
