import { COMPANY } from '@/lib/company';

/** RFC 9116 asks for a date less than a year away, so a file nobody looks after goes stale. RUNBOOK "Monthly checks" renews it. */
const EXPIRES = '2027-12-01T00:00:00.000Z';

export const dynamic = 'force-static';

export function GET() {
  const body = [
    `Contact: mailto:${COMPANY.emails.security}`,
    `Expires: ${EXPIRES}`,
    'Preferred-Languages: en',
    'Canonical: https://talented.sg/.well-known/security.txt',
    'Policy: https://talented.sg/security',
    '',
  ].join('\n');
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
