import type { ReactNode } from 'react';
import { TERMS_VERSION } from '@talented/core';
import { Footer, Nav } from './chrome';
import { COMPANY, companyComplete, companyLine } from '@/lib/company';

const updated = new Date(`${TERMS_VERSION}T00:00:00Z`).toLocaleDateString('en-SG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Shared frame for the legal pages. The terms version (packages/core legal.ts) is the date shown. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Nav />
      <main className="legal">
        <h1>{title}</h1>
        <p className="updated">Last updated {updated}</p>
        {children}
      </main>
      <Footer />
    </>
  );
}

/** "talented is run by …" with the registered details, or a placeholder until they're filled in. */
export function WhoWeAre() {
  return (
    <p>
      talented is a product of {COMPANY.name}, a company registered in {COMPANY.country}
      {companyComplete() ? <> ({companyLine()})</> : <> (registration details to be added)</>}.
      In these pages “we” and “us” means {COMPANY.legalName ?? COMPANY.name}.
    </p>
  );
}

export const Mail = ({ to }: { to: keyof typeof COMPANY.emails }) => <a href={`mailto:${COMPANY.emails[to]}`}>{COMPANY.emails[to]}</a>;
