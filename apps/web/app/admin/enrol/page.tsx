import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { ENROL_COOKIE, flashMessage, readEnrolCookie } from '@/lib/admin';
import { enrol } from '../actions';

export default async function Enrol({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const q = await searchParams;
  const error = await flashMessage(q.error);
  const pending = readEnrolCookie((await cookies()).get(ENROL_COOKIE)?.value);
  if (!pending.uri || !pending.secret) redirect('/admin/sign-in?expired=1');
  const qr = await QRCode.toDataURL(pending.uri, { margin: 1, width: 220 });
  return (
    <main className="adm-auth">
      <h1>Set up your authenticator</h1>
      <p className="adm-muted">Scan this with an authenticator app (for example 1Password, Google Authenticator or Microsoft Authenticator), then enter the code it shows. You’ll need it every time you sign in.</p>
      {error ? <p className="adm-msg err" role="alert">{error}</p> : null}
      <div style={{ display: 'flex', justifyContent: 'center', margin: '16px 0' }}>
        <img src={qr} width={220} height={220} alt="QR code for your authenticator app" />
      </div>
      <p className="adm-muted">Can’t scan? Enter this key: <code style={{ wordBreak: 'break-all' }}>{pending.secret}</code></p>
      <form action={enrol}>
        <label htmlFor="totp">Code from the app</label>
        <input id="totp" name="totp" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required />
        <button className="go" type="submit">Finish set-up</button>
      </form>
    </main>
  );
}
