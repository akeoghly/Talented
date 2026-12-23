import sharp, { type Metadata } from 'sharp';
import { HttpError } from './http';

/**
 * Photo processing (B6). Every upload is decoded and re-encoded here, never
 * stored as sent:
 *
 * - Only JPEG, PNG and WebP are accepted, judged by the decoder, not by the
 *   file name or Content-Type.
 * - A pixel limit stops "decompression bombs" (small files that expand to
 *   gigabytes).
 * - The picture is turned upright from its EXIF orientation, then written as a
 *   fresh JPEG with no metadata at all: no GPS position, camera serial, date or
 *   editing history survives.
 */

export const UPLOAD_MAX_BYTES = 12 * 1024 * 1024;
export const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_INPUT_PIXELS = 50_000_000; // about 8,600 × 5,800
const MIN_SHORT_SIDE = 400;
const FULL_EDGE = 1600;
const THUMB_EDGE = 480;

// A 50-megapixel photo takes about 150 MB once decoded and the server has 512 MB, so photos
// are decoded one after another and libvips keeps nothing between them.
sharp.cache(false);
let last: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const mine = last.then(work, work);
  last = mine.catch(() => undefined);
  return mine;
}

export interface ProcessedPhoto {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
}

const unusable = (message: string) => new HttpError(400, 'bad_photo', message);

export async function processPhoto(input: Buffer): Promise<ProcessedPhoto> {
  const open = () => sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error', pages: 1 });
  let meta: Metadata;
  try {
    meta = await open().metadata();
  } catch (e) {
    if (/pixel limit/i.test((e as Error).message)) throw unusable('That photo is too large. Use one under 50 megapixels.');
    throw unusable('That file isn’t a photo we can read. Use a JPEG, PNG or WebP.');
  }
  if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) throw unusable('Use a JPEG, PNG or WebP photo.');
  if (!meta.width || !meta.height) throw unusable('That photo has no size.');
  if (meta.width * meta.height > MAX_INPUT_PIXELS) throw unusable('That photo is too large. Use one under 50 megapixels.');
  // `autoOrient` dimensions: a portrait phone photo is stored sideways with an orientation flag.
  const upright = (meta.orientation ?? 1) >= 5 ? { w: meta.height, h: meta.width } : { w: meta.width, h: meta.height };
  if (Math.min(upright.w, upright.h) < MIN_SHORT_SIDE) throw unusable(`That photo is too small. Use one at least ${MIN_SHORT_SIDE} pixels on its shorter side.`);

  try {
    const encode = (edge: number, quality: number) => open()
      .rotate() // apply EXIF orientation before the metadata goes
      .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .jpeg({ quality, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    const [full, thumb] = await oneAtATime(async () => [await encode(FULL_EDGE, 82), await encode(THUMB_EDGE, 78)] as const);
    return { full: full.data, thumb: thumb.data, width: full.info.width, height: full.info.height };
  } catch {
    throw unusable('That photo couldn’t be processed. Try another one.');
  }
}
