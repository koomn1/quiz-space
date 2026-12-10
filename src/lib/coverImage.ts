/**
 * Cover photos used to be uploaded exactly as the user picked them: a 4 MB phone
 * photo stayed a 4 MB phone photo, and a 6000 px camera JPEG stayed 6000 px wide
 * even though the profile hero never draws it wider than a banner. The profile
 * (and the leaderboard card) then paid that download on every cold load.
 *
 * Everything here runs in the browser before the upload, so storage and every
 * later read only ever see the small webp.
 */

/** Longest edge kept, in px. A cover is drawn as a wide banner; 1600 covers 2x on a phone and a laptop. */
export const COVER_IMAGE_MAX_EDGE = 1600;
export const COVER_IMAGE_QUALITY = 0.82;
export const COVER_IMAGE_MIME = 'image/webp';

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

export type PreparedCoverImage = {
  blob: Blob;
  contentType: string;
  extension: string;
  /** Encoded size, or 0 when the original bytes were kept. */
  width: number;
  height: number;
  /** True when the bytes were decoded and re-encoded; false when the original file was passed through. */
  converted: boolean;
};

export type CoverDecodedImage = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

export type CoverImageEnv = {
  decode: (file: Blob) => Promise<CoverDecodedImage | null>;
  encode: (
    image: CoverDecodedImage,
    width: number,
    height: number,
    mime: string,
    quality: number,
  ) => Promise<Blob | null>;
};

/**
 * Scale a source image down to fit inside `maxEdge` on its longest side.
 * Never upscales: a cover that is already small keeps its own size.
 */
export function fitCoverWithin(
  width: number,
  height: number,
  maxEdge: number = COVER_IMAGE_MAX_EDGE,
): { width: number; height: number } {
  const sourceWidth = Number.isFinite(width) && width > 0 ? Math.round(width) : 0;
  const sourceHeight = Number.isFinite(height) && height > 0 ? Math.round(height) : 0;
  if (!sourceWidth || !sourceHeight) return { width: 1, height: 1 };
  const longest = Math.max(sourceWidth, sourceHeight);
  if (longest <= maxEdge) return { width: sourceWidth, height: sourceHeight };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

function fileNameOf(file: Blob): string {
  const name = (file as File).name;
  return typeof name === 'string' ? name : '';
}

function extensionOf(file: Blob): string {
  const byMime = EXTENSION_BY_MIME[(file.type || '').toLowerCase()];
  if (byMime) return byMime;
  const byName = fileNameOf(file).split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  return byName && byName.length <= 5 ? byName : 'jpg';
}

function keepOriginal(file: Blob): PreparedCoverImage {
  return {
    blob: file,
    contentType: file.type || 'image/jpeg',
    extension: extensionOf(file),
    width: 0,
    height: 0,
    converted: false,
  };
}

export const browserCoverImageEnv: CoverImageEnv = {
  async decode(file) {
    if (typeof createImageBitmap === 'function') {
      try {
        return await createImageBitmap(file);
      } catch {
        /* fall through to the <img> path */
      }
    }
    if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
    return await new Promise<CoverDecodedImage | null>((resolve) => {
      const objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      image.src = objectUrl;
    });
  },

  async encode(image, width, height, mime, quality) {
    const hasOffscreen = typeof OffscreenCanvas === 'function';
    if (!hasOffscreen && typeof document === 'undefined') return null;
    const canvas: any = hasOffscreen
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d');
    if (!context) return null;
    if ('imageSmoothingQuality' in context) context.imageSmoothingQuality = 'high';
    context.drawImage(image as any, 0, 0, width, height);
    if (typeof canvas.convertToBlob === 'function') {
      try {
        const blob: Blob = await canvas.convertToBlob({ type: mime, quality });
        return blob.type === mime ? blob : null;
      } catch {
        return null;
      }
    }
    if (typeof canvas.toBlob !== 'function') return null;
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob: Blob | null) => {
        resolve(blob && blob.type === mime ? blob : null);
      }, mime, quality);
    });
  },
};

/**
 * Shrink a cover to `COVER_IMAGE_MAX_EDGE` and encode it as webp.
 *
 * Falls back, in order: jpeg at the same size when the browser cannot produce
 * webp, then the untouched original when the image cannot be decoded at all, so
 * a cover upload never fails because of the conversion.
 */
export async function prepareCoverImage(
  file: Blob,
  env: CoverImageEnv = browserCoverImageEnv,
): Promise<PreparedCoverImage> {
  if (file.type && !file.type.toLowerCase().startsWith('image/')) return keepOriginal(file);
  // An animated gif is the one cover where re-encoding would delete something the
  // user chose (the animation), so it is stored as it came in.
  if (file.type?.toLowerCase() === 'image/gif') return keepOriginal(file);

  let decoded: CoverDecodedImage | null = null;
  try {
    decoded = await env.decode(file);
  } catch {
    decoded = null;
  }
  if (!decoded) return keepOriginal(file);

  const target = fitCoverWithin(decoded.width, decoded.height);

  try {
    const webp = await env.encode(decoded, target.width, target.height, COVER_IMAGE_MIME, COVER_IMAGE_QUALITY);
    if (webp) {
      return {
        blob: webp,
        contentType: COVER_IMAGE_MIME,
        extension: 'webp',
        width: target.width,
        height: target.height,
        converted: true,
      };
    }
    const jpeg = await env.encode(decoded, target.width, target.height, 'image/jpeg', COVER_IMAGE_QUALITY);
    if (jpeg) {
      return {
        blob: jpeg,
        contentType: 'image/jpeg',
        extension: 'jpg',
        width: target.width,
        height: target.height,
        converted: true,
      };
    }
  } catch {
    /* fall through to the original */
  }
  return keepOriginal(file);
}
