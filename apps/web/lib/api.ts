import type { UsageTerms } from '@talented/core';
import { asWebsite, forVisitor } from './upstream';

/** Server-side only: the API base URL and the mobile web app URL. */
export const API_URL = process.env.API_URL ?? 'http://localhost:4000';
// Read at run time (not NEXT_PUBLIC_, which is fixed at build), so one image serves staging and production.
export const APP_URL = process.env.APP_URL ?? 'http://localhost:8081';

export interface PublicRole {
  id: string; name: string; description: string | null; ageMin: number; ageMax: number; fee: string; feeNote: string;
  shootDates: string[]; fittingDate: string | null; applicationMode: string; languages: string[]; selfTape: string;
}
export interface PublicCasting {
  id: string; title: string; category: string; status: string; closesAt: string; location: string; usage: UsageTerms;
  usageShort: string; usageLong: string; posterType: 'agency' | 'company'; posterName: string; posterVerified: boolean;
  client: string | null; agencyCommissionPct: number | null; roles: PublicRole[];
}
/** Photo links signed for 10 minutes; present only when the agency shared photos. */
export interface PackagePhoto { url: string; thumbUrl: string; width: number; height: number }

export interface PublicPackage {
  title: string; agency: { name: string; verified: boolean }; clientName: string; expiresAt: string;
  show: { photos: boolean; sizes: boolean; reels: boolean; rates: boolean };
  talent: Array<{ id: string; name: string; tone: number; playingAge: string; heightCm?: number | null; languages?: string[]; photoCount?: number; photos?: PackagePhoto[]; hasReel?: boolean }>;
}

export type Result<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

export async function get<T>(path: string, revalidate = 60): Promise<Result<T>> {
  try {
    // A cached answer serves many visitors, so it's asked for in the website's own name.
    const who = revalidate === 0 ? await forVisitor() : asWebsite();
    const res = await fetch(`${API_URL}${path}`, { headers: who, next: { revalidate } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, message: body?.message ?? 'Something went wrong.' };
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, status: 503, message: 'Talented is unreachable right now. Try again in a minute.' };
  }
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDate(d: string): string {
  const x = new Date(d.length === 10 ? `${d}T00:00:00Z` : d);
  return `${DAY[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}`;
}
export function closesIn(iso: string): string {
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86400_000);
  if (days <= 0) return 'Closed';
  return days === 1 ? 'Closes tomorrow' : `Closes in ${days} days`;
}
export const CATEGORY: Record<string, string> = { tvc: 'TVC', ecom: 'E-com', print: 'Print', kol: 'KOL', event: 'Event', film: 'Film', fashion: 'Fashion', hosting: 'Hosting' };
