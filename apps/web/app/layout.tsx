import type { Metadata } from 'next';
import { Bricolage_Grotesque, Instrument_Sans } from 'next/font/google';
import './globals.css';

const heading = Bricolage_Grotesque({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-heading' });
const body = Instrument_Sans({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-body' });

export const metadata: Metadata = {
  title: { default: 'Talented: castings, agencies and talent in Singapore', template: '%s · Talented' },
  description: 'Paid castings with the fee, dates and usage up front. Every poster verified. Agencies keep their talent. Talent never pay.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-SG" className={`${heading.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
