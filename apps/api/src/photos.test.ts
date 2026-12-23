import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import sharp from 'sharp';
import { harness, type Harness } from './test/actors';
import { localStore, r2Store } from './media';
import { photoKey } from './photos';
import { processPhoto } from './images';

/** Photo uploads (B6) and profile editing (B10). */

let h: Harness;
let ip = 0;
const from = () => `203.0.113.${(ip++ % 200) + 1}`;
const auth = (t: string | undefined) => ({ authorization: `Bearer ${t}` });

/** A portrait phone photo: stored 600×400 with "rotate 90°", carrying GPS and camera details. */
async function phonePhoto(size = { width: 600, height: 400 }) {
  return sharp({ create: { ...size, channels: 3, background: '#b0507a' } })
    .withExif({ IFD0: { ImageDescription: 'secret-place', Copyright: 'cam-serial-123' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '1/1 17/1 0/1' } })
    .withMetadata({ orientation: 6 })
    .jpeg().toBuffer();
}

function upload(token: string | undefined, body: Buffer, type = 'image/jpeg') {
  return h.app.inject({ method: 'POST', url: '/me/photos', payload: body, headers: { ...auth(token), 'content-type': type }, remoteAddress: from() });
}
/** Reads a signed link through the API (local storage). */
const open = (link: string) => h.app.inject({ method: 'GET', url: link.replace(/^https?:\/\/[^/]+/, '') });

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('photo uploads (B6)', () => {
  let first: { id: string; url: string; thumbUrl: string; width: number; height: number };

  it('re-encodes uploads: upright, resized, and with no metadata at all', async () => {
    const input = await phonePhoto();
    expect((await sharp(input).metadata()).exif?.toString('latin1')).toContain('secret-place');
    const res = await upload(h.token('talent'), input);
    expect(res.statusCode).toBe(200);
    first = res.json();
    expect(first).toMatchObject({ width: 400, height: 600 }); // turned upright

    const file = await open(first.url);
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toBe('image/jpeg');
    const meta = await sharp(file.rawPayload).metadata();
    expect(meta.format).toBe('jpeg');
    expect([meta.width, meta.height]).toEqual([400, 600]);
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.iptc).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(file.rawPayload.includes(Buffer.from('secret-place'))).toBe(false);
    expect(file.rawPayload.includes(Buffer.from('GPS'))).toBe(false);

    const thumb = await sharp((await open(first.thumbUrl)).rawPayload).metadata();
    expect(Math.max(thumb.width!, thumb.height!)).toBeLessThanOrEqual(480);
  });

  it('refuses files that aren’t usable photos', async () => {
    const t = h.token('talent');
    expect((await upload(t, Buffer.from('<?php echo "hi"; ?>'))).json().error).toBe('bad_photo');
    expect((await upload(t, await sharp({ create: { width: 200, height: 200, channels: 3, background: '#000' } }).jpeg().toBuffer())).json().error).toBe('bad_photo');
    const gif = await sharp({ create: { width: 500, height: 500, channels: 3, background: '#000' } }).gif().toBuffer();
    expect((await upload(t, gif, 'image/jpeg')).json().error).toBe('bad_photo'); // judged by content, not the header
    expect((await upload(t, gif, 'image/gif')).statusCode).toBe(415);
  });

  it('refuses decompression bombs before decoding them', async () => {
    const bomb = await sharp({ create: { width: 9000, height: 6000, channels: 3, background: '#fff' } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(1_000_000);
    await expect(processPhoto(bomb)).rejects.toMatchObject({ code: 'bad_photo', message: expect.stringContaining('too large') });
  });

  it('only opens with a valid, unexpired signature', async () => {
    expect((await open(first.url.replace(/s=[^&]+/, 's=forged'))).statusCode).toBe(404);
    expect((await open(first.url.replace(`/${first.id}/full`, `/${first.id}/thumb`))).statusCode).toBe(404); // signature is per file
    let now = Date.now();
    const store = localStore({ publicApiUrl: 'http://x', secret: Buffer.alloc(32, 1), now: () => now });
    const key = photoKey('u_a', 'ph_a', 'full');
    await store.put(key, Buffer.from('jpeg'), 'image/jpeg');
    const link = new URL(await store.link(key));
    const read = () => store.readSigned!(key, link.searchParams.get('e')!, link.searchParams.get('s')!);
    expect(await read()).toEqual(Buffer.from('jpeg'));
    now += 11 * 60_000; // links last 10 minutes
    expect(await read()).toBeNull();
    await expect(store.put('../../etc/passwd', Buffer.from('x'), 'image/jpeg')).rejects.toThrow();
  });

  it('signs every R2 request, and gives out presigned links that expire in 10 minutes', async () => {
    const calls: Request[] = [];
    const fake = (async (r: Request) => { calls.push(r); return new Response(null, { status: 200 }); }) as unknown as typeof fetch;
    const store = r2Store({ accountId: '0123456789abcdef0123456789abcdef', bucket: 'talented-media', accessKeyId: 'AKID', secretAccessKey: 'SECRET' }, fake);
    const key = photoKey('u_a', 'ph_a', 'full');
    await store.put(key, Buffer.from('jpeg'), 'image/jpeg');
    expect(calls[0]!.method).toBe('PUT');
    expect(calls[0]!.url).toBe(`https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/talented-media/${key}`);
    expect(calls[0]!.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=AKID\/\d{8}\/auto\/s3\/aws4_request/);
    const link = new URL(await store.link(key));
    expect(link.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(link.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(link.href).not.toContain('SECRET');
    await expect(store.link('photos/../../secrets.txt')).rejects.toThrow();
  });

  it('orders, deletes and counts photos; only your own', async () => {
    const t = h.token('talent');
    const second = (await upload(t, await phonePhoto({ width: 800, height: 600 }))).json();
    const reordered = await h.app.inject({ method: 'PUT', url: '/me/photos/order', payload: { ids: [second.id, first.id] }, headers: auth(t) });
    expect(reordered.json().map((p: { id: string }) => p.id)).toEqual([second.id, first.id]);
    expect((await h.app.inject({ method: 'PUT', url: '/me/photos/order', payload: { ids: [second.id] }, headers: auth(t) })).json().error).toBe('bad_order');

    // Someone else can't delete it, and it doesn't confirm the photo exists.
    expect((await h.app.inject({ method: 'DELETE', url: `/me/photos/${second.id}`, headers: auth(h.token('freelancer')) })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'DELETE', url: `/me/photos/${second.id}`, headers: auth(t) })).statusCode).toBe(200);
    expect((await open(second.url)).statusCode).toBe(404); // the file is gone too
    const me = (await h.app.inject({ method: 'GET', url: '/me', headers: auth(t) })).json();
    expect(me.photos.map((p: { id: string }) => p.id)).toEqual([first.id]);
    expect(me.profile.photoCount).toBe(1);
  });

  it('allows twelve photos at most', async () => {
    await h.handle.db.execute(sql`insert into photos (id, user_id, position, width, height, bytes)
      select 'ph_fill' || g, 'u_faizal', g, 400, 600, 1 from generate_series(0, 11) g`);
    expect((await upload(h.token('freelancer'), await phonePhoto())).json().error).toBe('too_many_photos');
    await h.handle.db.execute(sql`delete from photos where id like 'ph_fill%'`);
  });
});

describe('who sees photos (B6)', () => {
  it('shows them to the talent’s verified agency, and nothing at all once it isn’t verified', async () => {
    const roster = async () => (await h.app.inject({ method: 'GET', url: '/agency/roster', headers: auth(h.token('agency')) })).json();
    const daniel = (r: { talent: Array<{ id: string; photo: string | null }> }) => r.talent.find((x) => x.id === 'u_daniel')!;
    expect(daniel(await roster()).photo).toMatch(/\/media\/photos\/u_daniel\//);
    const detail = (await h.app.inject({ method: 'GET', url: '/agency/roster/u_daniel', headers: auth(h.token('agency')) })).json();
    expect(detail.photos).toHaveLength(1);

    await h.handle.db.execute(sql`update orgs set verification = 'pending' where id = 'org_starlight'`);
    try {
      expect((await roster()).talent).toEqual([]);
      expect((await h.app.inject({ method: 'GET', url: '/agency/roster/u_daniel', headers: auth(h.token('agency')) })).statusCode).toBe(403);
    } finally {
      await h.handle.db.execute(sql`update orgs set verification = 'verified' where id = 'org_starlight'`);
    }
  });

  it('shows applicants’ photos to the casting’s verified poster only', async () => {
    // Arjun applied to Northbay's c_telco; give him a photo.
    const { full, thumb, width, height } = await processPhoto(await phonePhoto());
    await h.media.put(photoKey('u_arjun', 'ph_arjun', 'full'), full, 'image/jpeg');
    await h.media.put(photoKey('u_arjun', 'ph_arjun', 'thumb'), thumb, 'image/jpeg');
    await h.handle.db.execute(sql`insert into photos (id, user_id, position, width, height, bytes) values ('ph_arjun', 'u_arjun', 0, ${width}, ${height}, ${full.length})`);

    const res = await h.app.inject({ method: 'GET', url: '/castings/c_telco/applicants', headers: auth(h.token('company')) });
    const arjun = res.json().applicants.find((a: { talent: { id: string } }) => a.talent.id === 'u_arjun');
    expect(arjun.talent.photos).toHaveLength(1);
    expect((await open(arjun.talent.photos[0].url)).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'GET', url: '/castings/c_telco/applicants', headers: auth(h.token('otherCompany')) })).statusCode).toBe(403);
  });

  it('puts photos in a package only when the agency chose to share them', async () => {
    const make = async (photos: boolean) => (await h.app.inject({
      method: 'POST', url: '/packages', headers: auth(h.token('agency')),
      payload: { title: 'Dad options', clientName: 'A bank', talentIds: ['u_daniel'], show: { photos, sizes: true, reels: true, rates: false }, expiresInDays: 7 },
    })).json().token as string;
    const view = async (token: string) => (await h.app.inject({ method: 'GET', url: `/public/packages/${token}`, remoteAddress: from() })).json();
    const shared = await view(await make(true));
    expect(shared.talent[0].photos).toHaveLength(1);
    expect(shared.talent[0].photos[0]).not.toHaveProperty('id');
    expect((await view(await make(false))).talent[0]).not.toHaveProperty('photos');
  });

  it('never puts photos on public casting pages', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/public/castings/c_telco' });
    expect(res.body).not.toContain('/media/');
  });

  it('removes the files when an account is erased', async () => {
    const t = h.token('freelancer');
    const shot = (await upload(t, await phonePhoto())).json();
    expect((await open(shot.url)).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'POST', url: '/me/delete', payload: { confirm: 'DELETE' }, headers: auth(t) })).statusCode).toBe(200);
    const { purgeDueAccounts } = await import('./routes/account');
    expect(await purgeDueAccounts(h.handle.db, h.media, new Date(Date.now() + 15 * 86400_000))).toBe(1);
    expect((await open(shot.url)).statusCode).toBe(404);
    const left = await h.handle.db.execute(sql`select count(*)::int as n from photos where user_id = 'u_faizal'`);
    expect((left as unknown as { rows: Array<{ n: number }> }).rows?.[0]?.n ?? (left as unknown as Array<{ n: number }>)[0]!.n).toBe(0);
  });
});

describe('profile editing (B10)', () => {
  const profile = {
    displayName: 'Daniel Lim', playingAgeMin: 31, playingAgeMax: 38, heightCm: 178, languages: ['English', 'Mandarin', 'Hokkien'],
    workTypes: ['acting', 'modelling'], region: 'Tampines', bio: 'Warm, natural screen presence.', openToRepresentation: false,
  };
  const patch = (token: string | undefined, body: object) => h.app.inject({ method: 'PATCH', url: '/me/talent/profile', payload: body, headers: auth(token) });

  it('saves the comp card fields', async () => {
    const res = await patch(h.token('talent'), profile);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ playingAgeMin: 31, languages: ['English', 'Mandarin', 'Hokkien'], region: 'Tampines' });
    const seen = (await h.app.inject({ method: 'GET', url: '/agency/roster/u_daniel', headers: auth(h.token('agency')) })).json();
    expect(seen.profile.languages).toContain('Hokkien');
  });

  it('keeps contact details out of the bio and checks the ranges', async () => {
    expect((await patch(h.token('talent'), { ...profile, bio: 'WhatsApp me on 9123 4567' })).statusCode).toBe(400);
    expect((await patch(h.token('talent'), { ...profile, playingAgeMin: 40 })).statusCode).toBe(400);
    expect((await patch(h.token('talent'), { ...profile, heightCm: 900 })).statusCode).toBe(400);
  });

  it('is for talent only', async () => {
    expect((await patch(h.token('company'), profile)).statusCode).toBe(403);
  });
});
