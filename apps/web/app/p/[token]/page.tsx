import type { Metadata } from 'next';
import { get, shortDate, type PublicPackage } from '@/lib/api';
import { Portrait } from '../../portrait';

export const metadata: Metadata = { title: 'Talent package', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function PackagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = await get<PublicPackage>(`/public/packages/${encodeURIComponent(token)}`, 0);
  if (!res.ok) {
    return (
      <main className="page" style={{ paddingTop: 80 }}>
        <span className="word">Talented</span>
        <h1>{res.status === 410 ? 'This link has expired' : res.status === 404 ? 'We can’t find this package' : 'Couldn’t load this package'}</h1>
        <p className="muted">{res.status === 404 ? 'Check the link, or ask the agency to send it again.' : res.message}</p>
      </main>
    );
  }
  const p = res.data;
  return (
    <main className="wrap" style={{ padding: '32px 32px 80px' }}>
      <span className="word">Talented</span>
      <p className="label" style={{ marginTop: 40 }}>For {p.clientName}</p>
      <h1 style={{ fontSize: 'clamp(36px, 5vw, 56px)', marginTop: 8 }}>{p.title}</h1>
      <p className="muted" style={{ marginTop: 10 }}>
        From {p.agency.name}{p.agency.verified ? <span className="tick"> ✓ verified agency</span> : null} · {p.talent.length} talent · link expires {shortDate(p.expiresAt)}
      </p>
      <div className="talent-grid">
        {p.talent.map((t) => (
          <article key={t.id} className="talent-card">
            {t.photos?.[0] ? (
              <a href={t.photos[0].url} target="_blank" rel="noopener noreferrer" className="headshot">
                <img src={t.photos[0].thumbUrl} alt={`${t.name}, headshot`} width={t.photos[0].width} height={t.photos[0].height} />
              </a>
            ) : <Portrait tone={t.tone} label={`No photo for ${t.name}`} />}
            <div className="info">
              <h3>{t.name}</h3>
              <span className="muted" style={{ fontSize: 15 }}>Playing age {t.playingAge}</span>
              {t.heightCm ? <span className="muted" style={{ fontSize: 15 }}>{t.heightCm} cm</span> : null}
              {t.languages?.length ? <span className="muted" style={{ fontSize: 15 }}>{t.languages.join(', ')}</span> : null}
              {t.photos && t.photos.length > 1 ? (
                <div className="more-photos">
                  {t.photos.slice(1).map((ph, i) => (
                    <a key={ph.thumbUrl} href={ph.url} target="_blank" rel="noopener noreferrer">
                      <img src={ph.thumbUrl} alt={`${t.name}, photo ${i + 2}`} width={ph.width} height={ph.height} />
                    </a>
                  ))}
                </div>
              ) : null}
              {t.hasReel ? <span className="pill pill-violet" style={{ justifySelf: 'start', marginTop: 4 }}>Reel available</span> : null}
            </div>
          </article>
        ))}
      </div>
      <div className="notice" style={{ marginTop: 40 }}>
        <p style={{ fontWeight: 600 }}>Interested in someone?</p>
        <p className="muted" style={{ fontSize: 15 }}>Reply to {p.agency.name} with their names. Contact details are never shared on this page.</p>
      </div>
    </main>
  );
}
