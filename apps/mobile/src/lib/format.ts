const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parse = (d: string) => new Date(d.length === 10 ? d + 'T00:00:00Z' : d);

/** "Mon 13 Jan" */
export function shortDate(d: string): string {
  const x = parse(d);
  return `${DAY[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}`;
}

/** "Mon 13 January 2027" */
export function longDate(d: string): string {
  const x = parse(d);
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${DAY[x.getUTCDay()]} ${x.getUTCDate()} ${months[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
}

/** "13" */
export const dayOfMonth = (d: string) => String(parse(d).getUTCDate());
/** "M" */
export const weekdayLetter = (d: string) => DAY[parse(d).getUTCDay()]!.charAt(0);

/** "2:30 pm" */
export function time12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`;
}

/** "Closes tomorrow", "Closes in 5 days", "Closed" */
export function closesLabel(iso: string, now = Date.now()): { text: string; urgent: boolean } {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return { text: 'Closed', urgent: false };
  const days = Math.ceil(ms / 86400_000);
  if (ms < 86400_000 && new Date(iso).getDate() === new Date(now).getDate()) return { text: 'Closes today', urgent: true };
  if (days <= 1) return { text: 'Closes tomorrow', urgent: true };
  return { text: `Closes in ${days} days`, urgent: days <= 2 };
}

/** "9:41", "Tue", "3 Jan" for message lists */
export function messageTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' });
  const days = (now.getTime() - d.getTime()) / 86400_000;
  if (days < 6) return DAY[d.getDay()]!;
  return `${d.getDate()} ${MON[d.getMonth()]}`;
}

export const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

export const CATEGORY_LABEL: Record<string, string> = {
  tvc: 'TVC', ecom: 'E-com', print: 'Print', kol: 'KOL', event: 'Event', film: 'Film', fashion: 'Fashion', hosting: 'Hosting',
};

export const MODE_LABEL: Record<string, string> = {
  open: 'Open to all', agency_only: 'Agency submissions only', direct_only: 'Direct applications only',
  roster_only: 'Our roster only', roster_and_freelancers: 'Our roster and freelancers',
};
