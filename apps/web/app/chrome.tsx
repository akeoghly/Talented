import Link from 'next/link';
import { LEGAL_PATHS } from '@talented/core';
import { APP_URL } from '@/lib/api';
import { COMPANY } from '@/lib/company';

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
        <div className="footer-col">
          <span>© {new Date().getFullYear()} Talented · Singapore</span>
          <span>Talented is a product of {COMPANY.name}.</span>
        </div>
        <div className="footer-col">
          <span>Talent never pay to apply. Every business is checked against ACRA records.</span>
          <nav className="footer-links" aria-label="Legal">
            <Link href={LEGAL_PATHS.terms}>Terms</Link>
            <Link href={LEGAL_PATHS.privacy}>Privacy</Link>
            <Link href={LEGAL_PATHS.guidelines}>Community guidelines</Link>
            <Link href={LEGAL_PATHS.noFees}>No fees, ever</Link>
            <Link href="/delete-account">Delete account</Link>
            <Link href="/security">Security</Link>
            <a href={`mailto:${COMPANY.emails.support}`}>Contact</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
