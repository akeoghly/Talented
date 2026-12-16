import Link from 'next/link';
import { APP_URL } from '@/lib/api';

export function Nav() {
  return (
    <header className="wrap nav">
      <Link href="/" className="word" aria-label="Talented home">Talented</Link>
      <nav className="nav-links" aria-label="Main">
        <a href="/#talent">For talent</a>
        <a href="/#agencies">For agencies</a>
        <a href="/#companies">For companies</a>
        <a href="/#pricing">Pricing</a>
        <a className="btn btn-ink btn-small" href={APP_URL}>Open the app</a>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <span>© {new Date().getFullYear()} Talented · Singapore</span>
        <span>Talent never pay to apply. Every business is checked against ACRA records.</span>
      </div>
    </footer>
  );
}
