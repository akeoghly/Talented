import Link from 'next/link';
import { APP_URL, CATEGORY, closesIn, get, shortDate, type PublicCasting } from '@/lib/api';
import { Footer, Nav } from './chrome';

export const revalidate = 60;

export default async function Home() {
  const res = await get<PublicCasting[]>('/public/castings');
  const castings = res.ok ? res.data.slice(0, 5) : [];
  return (
    <>
      <Nav />
      <main>
        <section className="wrap hero">
          <div>
            <p className="label">Singapore · advertising castings</p>
            <h1 style={{ marginTop: 16 }}>The fee, the dates and the usage. <em>Before</em> you apply.</h1>
            <p className="lead">Talented connects talent, agencies and the brands that hire them. Every poster is a verified business, agencies keep their talent, and talent never pay.</p>
            <div className="ctas">
              <a className="btn btn-primary" href={APP_URL}>Use it in your browser</a>
              <a className="btn btn-outline" href="#how">How it works</a>
            </div>
            <p className="stores muted">iPhone and Android apps with instant notifications are in beta with our design partners.</p>
          </div>

          <div className="sheet" aria-label="Castings open now">
            <div className="sheet-head">
              <span className="label">Open now</span>
              <span className="muted" style={{ fontSize: 14 }}>{res.ok ? `${res.data.length} castings` : 'Live list unavailable'}</span>
            </div>
            {castings.map((c) => {
              const r = c.roles[0];
              const closes = closesIn(c.closesAt);
              return (
                <Link key={c.id} href={`/c/${c.id}`} className="row">
                  <div>
                    <div className="meta">{c.posterName}{c.posterVerified ? <span className="tick" aria-label="verified"> ✓</span> : null}{c.client ? ` for ${c.client}` : ''}</div>
                    <h3>{c.title}</h3>
                  </div>
                  <div className="fee">{r?.fee}</div>
                  <div className="meta">{CATEGORY[c.category]} · {c.usageShort}{r?.shootDates[0] ? ` · shoot ${shortDate(r.shootDates[0])}` : ''}</div>
                  <div style={{ textAlign: 'right' }}>
                    {closes === 'Closes tomorrow' || closes === 'Closes in 2 days' ? <span className="pill pill-coral">{closes}</span> : <span className="meta">{closes}</span>}
                  </div>
                </Link>
              );
            })}
            {!castings.length ? <p className="muted" style={{ padding: 20 }}>{res.ok ? 'No open castings right now.' : res.message}</p> : null}
          </div>
        </section>

        <section className="bands">
          <div className="band b-talent" id="talent">
            <h2>For talent</h2>
            <ul>
              <li>Paid castings only, with the fee, dates and usage shown first</li>
              <li>Apply in two taps; follow every stage from sent to booked</li>
              <li>Callback addresses shared only after you confirm</li>
              <li>Free, always. Never pay to be cast</li>
            </ul>
            <a className="btn" href={APP_URL}>Find castings</a>
          </div>
          <div className="band b-agency" id="agencies">
            <h2>For agencies</h2>
            <ul>
              <li>Your whole roster’s week on one screen</li>
              <li>Submit to castings with clashes flagged from their calendars</li>
              <li>Direct applications by your talent are linked to you and credited</li>
              <li>Send client packages that never show contact details</li>
            </ul>
            <a className="btn" href={APP_URL}>Bring your roster</a>
          </div>
          <div className="band b-company" id="companies">
            <h2>For companies</h2>
            <ul>
              <li>Post a casting in about three minutes</li>
              <li>Choose who can apply: open, agencies only or direct only</li>
              <li>Shortlist, invite to callback and book in one place</li>
              <li>Your first casting is free</li>
            </ul>
            <a className="btn" href={APP_URL}>Post a casting</a>
          </div>
        </section>

        <section className="section" id="how">
          <div className="wrap">
            <h2>Built so everyone can trust the shortlist</h2>
            <div className="grid3">
              <div>
                <div className="n">01</div>
                <h3>Verified posters</h3>
                <p className="muted">Every agency and company is checked against its ACRA registration before it can post or message anyone.</p>
              </div>
              <div>
                <div className="n">02</div>
                <h3>Agencies keep their talent</h3>
                <p className="muted">When represented talent apply directly, the application is linked to their agency, who is copied in and credited. Agencies decide how direct applications work for each person.</p>
              </div>
              <div>
                <div className="n">03</div>
                <h3>No pay-to-be-cast</h3>
                <p className="muted">Messages asking talent for fees, deposits or paid portfolio shoots are held for review. Talent never pay, and nobody can pay to rank higher.</p>
              </div>
            </div>
          </div>
        </section>

        <hr className="hair" />

        <section className="section" id="pricing">
          <div className="wrap">
            <h2>Free during early access</h2>
            <p className="muted" style={{ marginTop: 16, maxWidth: '60ch' }}>Businesses that book talent pay for volume and pro tools once Talented reliably fills castings. Talent never pay. Prices below are what we plan to test with design partners.</p>
            <div className="plans">
              <div className="plan">
                <span className="label">Talent</span>
                <h3>Free</h3>
                <ul><li>Unlimited applications</li><li>Calendar and status updates</li><li>Push notifications in the app</li></ul>
              </div>
              <div className="plan featured">
                <span className="label">Agencies</span>
                <h3>Starter, free · Pro from S$99/mo</h3>
                <ul><li>Roster and submissions free up to 15 talent</li><li>Pro: unlimited roster, scouting, packages, 3 seats</li></ul>
              </div>
              <div className="plan">
                <span className="label">Companies</span>
                <h3>First casting free</h3>
                <ul><li>Then per casting from S$49, or Studio from S$149/mo</li><li>Studio: unlimited castings, client approval links, 3 seats</li></ul>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
