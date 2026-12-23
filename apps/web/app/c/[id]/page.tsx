import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { APP_URL, CATEGORY, closesIn, get, shortDate, type PublicCasting } from '@/lib/api';
import { Footer, Nav } from '../../chrome';

const MODE: Record<string, string> = {
  open: 'Open to all', agency_only: 'Agency submissions only', direct_only: 'Direct applications only',
  roster_only: 'Posting agency’s roster only', roster_and_freelancers: 'Posting agency’s roster and freelancers',
};

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const res = await get<PublicCasting>(`/public/castings/${encodeURIComponent(id)}`);
  if (!res.ok) return { title: 'Casting' };
  const r = res.data.roles[0];
  return { title: res.data.title, description: `${res.data.posterName}${r ? ` · ${r.fee} ${r.feeNote}` : ''} · ${res.data.usageLong}` };
}

export default async function CastingPage({ params }: Props) {
  const { id } = await params;
  const res = await get<PublicCasting>(`/public/castings/${encodeURIComponent(id)}`);
  if (!res.ok && res.status === 404) notFound();
  if (!res.ok) return <><Nav /><main className="page"><h1>Couldn’t load this casting</h1><p className="muted">{res.message}</p></main></>;
  const c = res.data;
  const open = c.status === 'open' && new Date(c.closesAt).getTime() > Date.now();
  return (
    <>
      <Nav />
      <main className="page">
        <p className="muted">{c.posterName}{c.posterVerified ? <span className="tick"> ✓ verified</span> : null} · {CATEGORY[c.category]}</p>
        <h1>{c.title}</h1>
        {c.client ? <p className="muted" style={{ fontSize: 19 }}>For {c.client}</p> : null}
        <div className="facts">
          <div><div className="label">Usage</div><div className="v">{c.usageLong}</div></div>
          <div><div className="label">Location</div><div className="v">{c.location}</div></div>
          <div><div className="label">Closes</div><div className="v">{open ? `${shortDate(c.closesAt)} · ${closesIn(c.closesAt).replace('Closes ', '')}` : 'Closed'}</div></div>
          <div><div className="label">Agency fee</div><div className="v">{c.agencyCommissionPct ? `${c.agencyCommissionPct}% from fee` : 'None'}</div></div>
        </div>
        <hr className="hair" />
        {c.roles.map((r) => (
          <section key={r.id} className="role">
            <div>
              <h2>{r.name}</h2>
              <p className="muted">Age {r.ageMin}–{r.ageMax}{r.languages.length ? ` · ${r.languages.join(', ')}` : ''}</p>
            </div>
            <p><span className="fee">{r.fee}</span> <span className="muted">{r.feeNote}</span></p>
            {r.description ? <p>{r.description}</p> : null}
            <div className="facts" style={{ padding: 0 }}>
              <div><div className="label">Shoot</div><div className="v">{r.shootDates.map(shortDate).join(', ')}</div></div>
              <div><div className="label">Fitting</div><div className="v">{r.fittingDate ? shortDate(r.fittingDate) : 'None'}</div></div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="pill">{MODE[r.applicationMode] ?? r.applicationMode}</span>
              {r.selfTape !== 'none' ? <span className="pill">{r.selfTape === 'required' ? 'Self-tape required' : 'Self-tape optional'}</span> : null}
            </div>
          </section>
        ))}
        {open ? (
          <div className="notice">
            <p style={{ fontWeight: 600 }}>Apply in the Talented app</p>
            <p className="muted" style={{ fontSize: 15, margin: '4px 0 14px' }}>It’s free. You’ll confirm the dates and get an update at every stage. If you’re with an agency, they’re copied in automatically.</p>
            <a className="btn btn-primary" href={`${APP_URL}/casting/${c.id}`}>Open this casting</a>
          </div>
        ) : <div className="notice"><p>This casting has closed.</p></div>}
      </main>
      <Footer />
    </>
  );
}
