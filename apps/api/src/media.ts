import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { AwsClient } from 'aws4fetch';
import type { Config } from './config';

/**
 * Photo storage (SECURITY.md §4.7, roadmap B6).
 *
 * Nothing is public. Every photo is read through a link that is signed for
 * 10 minutes and handed out only to people allowed to see it (photos.ts).
 *
 * - On servers: a private Cloudflare R2 bucket; links are S3 presigned URLs.
 * - Locally: a folder (or memory, in tests); links point at the API's own
 *   /media route, signed with an HMAC.
 */

export const LINK_TTL_SEC = 10 * 60;

/** Only keys this code writes are ever read back: photos/<userId>/<photoId>/<size>.jpg */
export const KEY_PATTERN = /^photos\/[A-Za-z0-9_]{1,40}\/[A-Za-z0-9_]{1,40}\/(full|thumb)\.jpg$/;

export interface MediaStore {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** A read link that stops working after `ttlSec`. */
  link(key: string, ttlSec?: number): Promise<string>;
  /** Local driver only: the bytes behind a signed link. */
  readSigned?(key: string, expires: string, signature: string): Promise<Buffer | null>;
}

export function createMediaStore(config: Config): MediaStore {
  const m = config.media;
  if (m.driver === 'r2') return r2Store(m);
  return localStore({ dir: m.dir, publicApiUrl: m.publicApiUrl, secret: mediaSecret(config.codePepper) });
}

function mediaSecret(pepper: Uint8Array) {
  return Buffer.from(hkdfSync('sha256', pepper, Buffer.alloc(0), 'talented-media-links-v1', 32));
}

function checkKey(key: string) {
  if (!KEY_PATTERN.test(key)) throw new Error(`refused media key: ${key}`);
}

// ---------- R2 ----------

export function r2Store(o: { accountId: string; bucket: string; accessKeyId: string; secretAccessKey: string }, fetchImpl: typeof fetch = fetch): MediaStore {
  const aws = new AwsClient({ accessKeyId: o.accessKeyId, secretAccessKey: o.secretAccessKey, service: 's3', region: 'auto' });
  const base = `https://${o.accountId}.r2.cloudflarestorage.com/${o.bucket}/`;
  const call = async (key: string, init: RequestInit) => {
    checkKey(key);
    const signed = await aws.sign(base + key, init);
    const res = await fetchImpl(signed);
    if (!res.ok && !(init.method === 'DELETE' && res.status === 404)) throw new Error(`R2 ${init.method} failed: ${res.status}`);
  };
  return {
    put: (key, body, contentType) => call(key, { method: 'PUT', body: new Uint8Array(body), headers: { 'content-type': contentType, 'cache-control': 'private, max-age=600' } }),
    delete: (key) => call(key, { method: 'DELETE' }),
    async link(key, ttlSec = LINK_TTL_SEC) {
      checkKey(key);
      const signed = await aws.sign(`${base}${key}?X-Amz-Expires=${ttlSec}`, { method: 'GET', aws: { signQuery: true } });
      return signed.url;
    },
  };
}

// ---------- local ----------

export function localStore(o: { dir?: string; publicApiUrl: string; secret: Buffer; now?: () => number }): MediaStore {
  const memory = new Map<string, Buffer>();
  const root = o.dir ? resolve(o.dir) : null;
  const now = o.now ?? Date.now;
  const sign = (key: string, expires: string) => createHmac('sha256', o.secret).update(`${key}\n${expires}`).digest('base64url');
  const path = (key: string) => {
    const p = join(root!, key);
    if (!p.startsWith(root! + '/')) throw new Error('refused media path');
    return p;
  };
  return {
    async put(key, body) {
      checkKey(key);
      if (!root) return void memory.set(key, body);
      await mkdir(dirname(path(key)), { recursive: true });
      await writeFile(path(key), body);
    },
    async delete(key) {
      checkKey(key);
      if (!root) return void memory.delete(key);
      await rm(path(key), { force: true });
    },
    async link(key, ttlSec = LINK_TTL_SEC) {
      checkKey(key);
      const expires = String(Math.floor(now() / 1000) + ttlSec);
      return `${o.publicApiUrl}/media/${key}?e=${expires}&s=${sign(key, expires)}`;
    },
    async readSigned(key, expires, signature) {
      if (!KEY_PATTERN.test(key) || !/^\d{1,12}$/.test(expires) || Number(expires) * 1000 < now()) return null;
      const want = Buffer.from(sign(key, expires));
      const got = Buffer.from(signature);
      if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
      if (!root) return memory.get(key) ?? null;
      return readFile(path(key)).catch(() => null);
    },
  };
}
