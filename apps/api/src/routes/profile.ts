import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { talentProfileSchema } from '@talented/core';
import { audit } from '../audit';
import type { Ctx } from '../context';
import { requireRole } from '../context';
import { photos, talentProfiles } from '../db/schema';
import { HttpError, notFound, parse } from '../http';
import { newId } from '../ids';
import { processPhoto, UPLOAD_MAX_BYTES, UPLOAD_TYPES } from '../images';
import { MAX_PHOTOS, photoKey, photosOf, syncPhotoCount } from '../photos';
import { DAY, enforce } from '../ratelimit';

/** Talent profile editing (B10) and photo uploads (B6). */
export function profileRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, media } = ctx;

  async function talent(req: Parameters<typeof requireRole>[1]) {
    const user = await requireRole(ctx, req, 'talent');
    const [profile] = await db.select().from(talentProfiles).where(eq(talentProfiles.userId, user.id));
    if (!profile) throw new HttpError(400, 'no_profile', 'Set up your talent profile first.');
    return { user, profile };
  }

  app.patch('/me/talent/profile', async (req) => {
    const { user } = await talent(req);
    const input = parse(talentProfileSchema, req.body);
    const [saved] = await db.update(talentProfiles).set({
      displayName: input.displayName,
      playingAgeMin: input.playingAgeMin,
      playingAgeMax: input.playingAgeMax,
      heightCm: input.heightCm,
      languages: input.languages,
      workTypes: input.workTypes,
      region: input.region,
      bio: input.bio || null,
      openToRepresentation: input.openToRepresentation,
    }).where(eq(talentProfiles.userId, user.id)).returning();
    return saved;
  });

  app.get('/me/photos', async (req) => {
    const { user } = await talent(req);
    return (await photosOf(ctx, [user.id])).get(user.id) ?? [];
  });

  /** Uploads held in memory at once on this instance: 8 × 12 MB fits beside the image work in 512 MB. */
  let uploading = 0;
  const MAX_UPLOADING = 8;

  // Large bodies are accepted on this route only, and only after the sender is known: the checks
  // run before any of the body is read (finding P4).
  app.register(async (scope) => {
  // Photos arrive as the raw image body. The decoder, not this header, decides what the file is.
  scope.addContentTypeParser(UPLOAD_TYPES, { parseAs: 'buffer', bodyLimit: UPLOAD_MAX_BYTES }, (_req, body, done) => done(null, body));

  const beforeBody = async (req: FastifyRequest, reply: FastifyReply) => {
    const { user } = await talent(req);
    await enforce(db, `photo-upload:${user.id}`, 40, DAY, 'That’s a lot of uploads for one day. Try again tomorrow.');
    if (uploading >= MAX_UPLOADING) throw new HttpError(429, 'busy', 'Lots of photos are uploading right now. Try again in a moment.', 5);
    uploading += 1;
    let released = false;
    const release = () => { if (!released) { released = true; uploading -= 1; } };
    reply.raw.once('finish', release);
    reply.raw.once('close', release);
  };

  scope.post('/me/photos', { bodyLimit: UPLOAD_MAX_BYTES, onRequest: beforeBody }, async (req) => {
    const { user } = await talent(req);
    if (!Buffer.isBuffer(req.body)) throw new HttpError(415, 'unsupported_type', 'Send the photo as image/jpeg, image/png or image/webp.');
    const existing = await db.select({ position: photos.position }).from(photos).where(eq(photos.userId, user.id));
    if (existing.length >= MAX_PHOTOS) throw new HttpError(400, 'too_many_photos', `You can have up to ${MAX_PHOTOS} photos. Delete one first.`);

    const processed = await processPhoto(req.body);
    const id = newId('ph');
    const keys = [photoKey(user.id, id, 'full'), photoKey(user.id, id, 'thumb')] as const;
    await media.put(keys[0], processed.full, 'image/jpeg');
    await media.put(keys[1], processed.thumb, 'image/jpeg');
    try {
      await db.insert(photos).values({
        id, userId: user.id, width: processed.width, height: processed.height, bytes: processed.full.length,
        position: existing.reduce((m, p) => Math.max(m, p.position + 1), 0),
      });
    } catch (e) {
      await Promise.all(keys.map((k) => media.delete(k).catch(() => undefined)));
      throw e;
    }
    await syncPhotoCount(ctx, user.id);
    await audit(db, { actorType: 'user', actorId: user.id, action: 'photo.uploaded', subjectType: 'photo', subjectId: id, detail: { bytes: processed.full.length } });
    return (await photosOf(ctx, [user.id])).get(user.id)!.find((p) => p.id === id);
  });
  });

  app.delete('/me/photos/:id', async (req) => {
    const { user } = await talent(req);
    const { id } = req.params as { id: string };
    const [row] = await db.select().from(photos).where(and(eq(photos.id, id), eq(photos.userId, user.id)));
    if (!row) throw notFound('That photo');
    await db.delete(photos).where(eq(photos.id, id));
    await media.delete(photoKey(user.id, id, 'full'));
    await media.delete(photoKey(user.id, id, 'thumb'));
    // Close the gap so positions stay 0..n-1.
    const rest = await db.select({ id: photos.id }).from(photos).where(eq(photos.userId, user.id)).orderBy(asc(photos.position));
    for (const [i, p] of rest.entries()) await db.update(photos).set({ position: i }).where(eq(photos.id, p.id));
    await syncPhotoCount(ctx, user.id);
    await audit(db, { actorType: 'user', actorId: user.id, action: 'photo.deleted', subjectType: 'photo', subjectId: id });
    return { ok: true };
  });

  /** The full new order; the first photo becomes the headshot. */
  app.put('/me/photos/order', async (req) => {
    const { user } = await talent(req);
    const { ids } = parse(z.object({ ids: z.array(z.string().max(40)).max(MAX_PHOTOS) }), req.body);
    const mine = await db.select({ id: photos.id }).from(photos).where(eq(photos.userId, user.id));
    const have = new Set(mine.map((p) => p.id));
    if (ids.length !== have.size || new Set(ids).size !== ids.length || ids.some((i) => !have.has(i))) {
      throw new HttpError(400, 'bad_order', 'Send every one of your photos, each once.');
    }
    for (const [i, id] of ids.entries()) await db.update(photos).set({ position: i }).where(eq(photos.id, id));
    return (await photosOf(ctx, [user.id])).get(user.id) ?? [];
  });

  /** Local storage only: photo files behind signed, expiring links. On servers, links go straight to R2. */
  app.get('/media/*', async (req, reply) => {
    const key = (req.params as { '*': string })['*'];
    const { e, s } = parse(z.object({ e: z.string().max(20), s: z.string().max(100) }), req.query);
    const body = media.readSigned ? await media.readSigned(key, e, s) : null;
    if (!body) throw new HttpError(404, 'not_found', 'This link has expired or isn’t valid.');
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'private, max-age=600').send(body);
  });
}
