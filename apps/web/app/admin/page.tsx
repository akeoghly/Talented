import Link from 'next/link';
import { adminApi, flashMessage } from '@/lib/admin';
import { act, signOut } from './actions';

interface Overview { admin: string; pendingOrgs: number; openReports: number; heldMessages: number; activeUsers: number }
interface AdminOrg {
  id: string; kind: string; name: string; uen: string; verification: string; suspended: boolean; createdAt: string;
  members: Array<{ name: string; email: string }>;
  sameUen: Array<{ id: string; name: string; verification: string }>;
  acra: null | { checkedAt: string; found: boolean | null; entityName: string | null; entityStatus: string | null; nameMatches: boolean | null; error: string | null };
}
interface AdminReport { id: string; reason: string; note: string | null; createdAt: string; reporter: string; subject: { type: string; id: string; label: string; text?: string; userId?: string; orgId?: string } }
interface Held { id: string; threadSubject: string; sender: string; senderId: string; body: string; reasons: string[]; createdAt: string }
interface Audit { id: string; actorType: string; actorId: string | null; action: string; subjectType: string; subjectId: string; detail: Record<string, unknown> | null; createdAt: string }

const TABS = [['orgs', 'Organisations'], ['reports', 'Reports'], ['held', 'Held messages'], ['audit', 'Audit log']] as const;
const REASON: Record<string, string> = { scam: 'Scam or fake casting', asks_for_money: 'Asks for money', harassment: 'Harassment', inappropriate: 'Inappropriate', fake: 'Impersonation', other: 'Other' };
const when = (iso: string) => new Date(iso).toLocaleString('en-SG', { timeZone: 'Asia/Singapore', dateStyle: 'medium', timeStyle: 'short' });

/** One button that posts to the shared server action. */
function Act({ tab, action, id, label, kind = 'ghost', note, status }: { tab: string; action: string; id: string; label: string; kind?: string; note?: 'required' | 'optional'; status?: string }) {
  return (
    <form action={act}>
      <input type="hidden" name="tab" value={tab} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="id" value={id} />
      {status ? <input type="hidden" name="status" value={status} /> : null}
      {note ? <input type="text" name="note" placeholder={note === 'required' ? 'Reason (required)' : 'Note (optional)'} required={note === 'required'} minLength={note === 'required' ? 3 : undefined} maxLength={500} /> : null}
      <button className={kind} type="submit">{label}</button>
    </form>
  );
}

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string; error?: string; done?: string }> }) {
  const q = await searchParams;
  const error = await flashMessage(q.error);
  const tab = TABS.some(([t]) => t === q.tab) ? q.tab! : 'orgs';
  const o = await adminApi<Overview>('/admin/overview');
  return (
    <>
      <header className="adm-top">
        <b>talented admin</b>
        <span className="adm-muted" style={{ color: '#ffffffaa' }}>{o.admin}</span>
        <span className="sp" />
        <form action={signOut}><button type="submit">Sign out</button></form>
      </header>
      <main className="adm-main">
        <div className="adm-stats">
          <div><b>{o.pendingOrgs}</b>organisations to verify</div>
          <div><b>{o.openReports}</b>open reports</div>
          <div><b>{o.heldMessages}</b>held messages</div>
          <div><b>{o.activeUsers}</b>active accounts</div>
        </div>
        <nav className="adm-tabs">
          {TABS.map(([t, label]) => <Link key={t} href={`/admin?tab=${t}`} aria-current={t === tab ? 'page' : undefined}>{label}</Link>)}
        </nav>
        {error ? <p className="adm-msg err" role="alert">{error}</p> : q.done ? <p className="adm-msg ok">Done.</p> : null}
        {tab === 'orgs' ? <Orgs status={q.status} /> : tab === 'reports' ? <Reports /> : tab === 'held' ? <HeldMessages /> : <AuditLog />}
      </main>
    </>
  );
}

async function Orgs({ status = 'pending' }: { status?: string }) {
  const rows = await adminApi<AdminOrg[]>(`/admin/orgs?status=${encodeURIComponent(status)}`);
  return (
    <section>
      <nav className="adm-tabs">
        {['pending', 'verified', 'rejected', 'unverified', 'suspended', 'all'].map((s) => (
          <Link key={s} href={`/admin?tab=orgs&status=${s}`} aria-current={s === status ? 'page' : undefined}>{s}</Link>
        ))}
      </nav>
      {rows.length === 0 ? <p className="adm-muted">Nothing here.</p> : rows.map((org) => (
        <article key={org.id} className="adm-card">
          <h3>{org.name} <span className="adm-pill">{org.kind}</span> <span className={`adm-pill ${org.verification === 'verified' ? 'ok' : ''}`}>{org.verification}</span>{org.suspended ? <span className="adm-pill warn"> suspended</span> : null}</h3>
          <div className="adm-muted">{[`UEN ${org.uen}`, `signed up ${when(org.createdAt)}`, org.members.map((m) => `${m.name || 'No name'} <${m.email}>`).join(', ') || 'no members'].join(' · ')}</div>
          <div style={{ marginTop: 8 }}>
            {!org.acra ? <span className="adm-muted">ACRA not checked yet.</span>
              : org.acra.error ? <span className="adm-pill warn">ACRA check failed: {org.acra.error}</span>
              : org.acra.found ? (
                <span>
                  ACRA: <b>{org.acra.entityName}</b> ({org.acra.entityStatus ?? 'status unknown'}){' '}
                  <span className={`adm-pill ${org.acra.nameMatches ? 'ok' : 'warn'}`}>{org.acra.nameMatches ? 'name matches' : 'name differs'}</span>
                </span>
              ) : <span className="adm-pill warn">UEN not found in ACRA data</span>}
          </div>
          {org.sameUen.length ? (
            <p className="adm-msg err">
              Same UEN as {org.sameUen.map((c) => `${c.name} (${c.verification})`).join(', ')}. Only one can be verified: check which is really the company.
            </p>
          ) : null}
          <p className="adm-muted">Before verifying: check the person works there (company website or LinkedIn, an email on the company’s domain), and that the UEN is live.</p>
          <div className="adm-row">
            <Act tab="orgs" status={status} action="org.acra" id={org.id} label="Run ACRA check" />
            {org.verification !== 'verified' ? <Act tab="orgs" status={status} action="org.verify" id={org.id} label="Verify" kind="go" note="optional" /> : null}
            {org.verification !== 'rejected' ? <Act tab="orgs" status={status} action="org.reject" id={org.id} label="Reject" kind="ink" note="required" /> : null}
            {org.suspended ? <Act tab="orgs" status={status} action="org.unsuspend" id={org.id} label="Lift suspension" /> : <Act tab="orgs" status={status} action="org.suspend" id={org.id} label="Suspend" kind="bad" note="required" />}
          </div>
        </article>
      ))}
    </section>
  );
}

async function Reports() {
  const rows = await adminApi<AdminReport[]>('/admin/reports?status=open');
  return (
    <section>
      {rows.length === 0 ? <p className="adm-muted">No open reports.</p> : rows.map((r) => (
        <article key={r.id} className="adm-card">
          <h3>{REASON[r.reason] ?? r.reason}</h3>
          <div className="adm-muted">{r.subject.label} · reported by {r.reporter} · {when(r.createdAt)}</div>
          {r.subject.text ? <div className="adm-quote">{r.subject.text}</div> : null}
          {r.note ? <p><b>Reporter’s note:</b> {r.note}</p> : null}
          <div className="adm-row">
            <Act tab="reports" action="report.actioned" id={r.id} label="Resolve: action taken" kind="go" note="required" />
            <Act tab="reports" action="report.dismissed" id={r.id} label="Dismiss" note="required" />
            {r.subject.userId ? <Act tab="reports" action="user.suspend" id={r.subject.userId} label="Suspend this person" kind="bad" note="required" /> : null}
            {r.subject.orgId ? <Act tab="reports" action="org.suspend" id={r.subject.orgId} label="Suspend the organisation" kind="bad" note="required" /> : null}
          </div>
        </article>
      ))}
    </section>
  );
}

async function HeldMessages() {
  const rows = await adminApi<Held[]>('/admin/held');
  return (
    <section>
      <p className="adm-muted">Held because they look like a request for money. Release only if it clearly isn’t: talent never pay to be cast.</p>
      {rows.length === 0 ? <p className="adm-muted">No held messages.</p> : rows.map((m) => (
        <article key={m.id} className="adm-card">
          <h3>{m.sender}</h3>
          <div className="adm-muted">{m.threadSubject} · {when(m.createdAt)} · flagged: {m.reasons.join(', ')}</div>
          <div className="adm-quote">{m.body}</div>
          <div className="adm-row">
            <Act tab="held" action="message.deny" id={m.id} label="Keep hidden" kind="ink" />
            <Act tab="held" action="message.release" id={m.id} label="Release" />
            <Act tab="held" action="user.suspend" id={m.senderId} label="Suspend the sender" kind="bad" note="required" />
          </div>
        </article>
      ))}
    </section>
  );
}

async function AuditLog() {
  const rows = await adminApi<Audit[]>('/admin/audit');
  return (
    <table>
      <thead><tr><th>When (SGT)</th><th>Who</th><th>Action</th><th>Subject</th><th>Detail</th></tr></thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id}>
            <td>{when(a.createdAt)}</td>
            <td>{a.actorType}{a.actorId ? ` · ${a.actorId}` : ''}</td>
            <td>{a.action}</td>
            <td>{a.subjectType} {a.subjectId}</td>
            <td className="adm-muted">{a.detail ? JSON.stringify(a.detail) : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
