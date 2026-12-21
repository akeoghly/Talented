import { asc, eq, inArray } from 'drizzle-orm';
import type { Ctx, OrgRow } from './context';
import { photos, talentProfiles } from './db/schema';
import { LINK_TTL_SEC } from './media';

/**
 * Who sees talent photos (B6, SECURITY.md §4.7).
 *
 * - The talent themselves.
 * - Members of a verified organisation that isn't suspended, and only in the
 *   views where the organisation already sees that person (its roster, Scout,
 *   applicants to its castings, its own packages).
 * - Nobody else: photos aren't in the public casting pages, and a pending
 *   organisation sees placeholders.
 *
 * Every link is signed for 10 minutes, so a copied link stops working.
 */

export const MAX_PHOTOS = 12;

export interface PhotoView {
  id: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
}

export const photoKey = (userId: string, photoId: string, size: 'full' | 'thumb') => `photos/${userId}/${photoId}/${size}.jpg`;

/** Organisations see photos once verified, and not while suspended. */
export const orgSeesPhotos = (org: OrgRow | null | undefined) => !!org && org.verification === 'verified' && !org.suspendedAt;

/** Every photo of each person, in order, with fresh links. */
export async function photosOf(ctx: Ctx, userIds: string[]): Promise<Map<string, PhotoView[]>> {
  const out = new Map<string, PhotoView[]>();
  if (!userIds.length) return out;
  const rows = await ctx.db.select().from(photos).where(inArray(photos.userId, [...new Set(userIds)])).orderBy(asc(photos.position));
  const views = await Promise.all(rows.map(async (p) => ({
    userId: p.userId,
    view: {
      id: p.id,
      url: await ctx.media.link(photoKey(p.userId, p.id, 'full'), LINK_TTL_SEC),
      thumbUrl: await ctx.media.link(photoKey(p.userId, p.id, 'thumb'), LINK_TTL_SEC),
      width: p.width,
      height: p.height,
    },
  })));
  for (const { userId, view } of views) out.set(userId, [...(out.get(userId) ?? []), view]);
  return out;
}

/** The headshot (first photo) thumbnail for each person, for lists. */
export async function headshots(ctx: Ctx, userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!userIds.length) return out;
  const rows = await ctx.db.select({ id: photos.id, userId: photos.userId, position: photos.position }).from(photos)
    .where(inArray(photos.userId, [...new Set(userIds)])).orderBy(asc(photos.position));
  const first = new Map<string, string>();
  for (const r of rows) if (!first.has(r.userId)) first.set(r.userId, r.id);
  await Promise.all([...first].map(async ([userId, id]) => out.set(userId, await ctx.media.link(photoKey(userId, id, 'thumb'), LINK_TTL_SEC))));
  return out;
}

/** Headshots only when the viewing organisation may see photos; otherwise an empty map (placeholders). */
export const headshotsFor = (ctx: Ctx, org: OrgRow | null | undefined, userIds: string[]) =>
  orgSeesPhotos(org) ? headshots(ctx, userIds) : Promise.resolve(new Map<string, string>());

export const photosFor = (ctx: Ctx, org: OrgRow | null | undefined, userIds: string[]) =>
  orgSeesPhotos(org) ? photosOf(ctx, userIds) : Promise.resolve(new Map<string, PhotoView[]>());

/** Keeps the profile's photo count (used for "Profile needs photos") in step with the table. */
export async function syncPhotoCount(ctx: Ctx, userId: string) {
  const rows = await ctx.db.select({ id: photos.id }).from(photos).where(eq(photos.userId, userId));
  await ctx.db.update(talentProfiles).set({ photoCount: rows.length }).where(eq(talentProfiles.userId, userId));
  return rows.length;
}

/** Removes a person's photos from storage and the table (account purge). */
export async function deleteAllPhotos(ctx: Ctx, userId: string) {
  const rows = await ctx.db.select({ id: photos.id }).from(photos).where(eq(photos.userId, userId));
  for (const r of rows) {
    await ctx.media.delete(photoKey(userId, r.id, 'full'));
    await ctx.media.delete(photoKey(userId, r.id, 'thumb'));
  }
  await ctx.db.delete(photos).where(eq(photos.userId, userId));
  return rows.length;
}
