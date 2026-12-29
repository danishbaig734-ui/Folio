import {
  COVER_DATA_URL_PREFIX,
  COVER_MAX_BYTES,
  COVER_TARGET_HEIGHT_PX,
  COVER_TARGET_WIDTH_PX,
  computeCenterCropRect,
  estimateDataUrlByteSize,
} from './bookshelf';

export interface ProcessedCoverImage {
  dataUrl: string;
  byteLength: number;
  width: number;
  height: number;
}

const MAX_INPUT_FILE_BYTES = 25 * 1024 * 1024;
const QUALITY_STEPS = [0.84, 0.76, 0.68, 0.6, 0.52, 0.44, 0.36, 0.28];

async function decodeImageSource(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, sx, sy, sw, sh, dw, dh) => {
          ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh);
        },
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement for formats createImageBitmap doesn't decode.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read this image file.'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, sx, sy, sw, sh, dw, dh) => {
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
      },
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * Automatically center-crops an imported image to the spine portrait ratio (300×700)
 * and compresses it to a WebP data URL strictly under 100 KB.
 */
export async function processDeckCoverFile(file: File): Promise<ProcessedCoverImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (PNG, JPG, WebP, etc.).');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Image file is too large (max 25 MB before compression).');
  }

  const source = await decodeImageSource(file);
  try {
    if (source.width < 1 || source.height < 1) {
      throw new Error('Image has invalid dimensions.');
    }

    const crop = computeCenterCropRect(
      source.width,
      source.height,
      COVER_TARGET_WIDTH_PX,
      COVER_TARGET_HEIGHT_PX
    );

    const canvas = document.createElement('canvas');
    let outW = COVER_TARGET_WIDTH_PX;
    let outH = COVER_TARGET_HEIGHT_PX;

    for (let scaleAttempt = 0; scaleAttempt < 3; scaleAttempt += 1) {
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Your browser could not prepare the image preview.');
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      source.draw(ctx, crop.sx, crop.sy, crop.sw, crop.sh, outW, outH);

      for (const quality of QUALITY_STEPS) {
        const dataUrl = canvas.toDataURL('image/webp', quality);
        if (!dataUrl.startsWith(COVER_DATA_URL_PREFIX)) {
          throw new Error('Your browser does not support WebP encoding for book covers.');
        }
        const byteLength = estimateDataUrlByteSize(dataUrl);
        if (byteLength > 0 && byteLength < COVER_MAX_BYTES) {
          return { dataUrl, byteLength, width: outW, height: outH };
        }
      }

      // Extremely noisy high-frequency images: trim dimensions slightly while preserving 3:7 ratio
      outW = Math.round(outW * 0.84);
      outH = Math.round(outH * 0.84);
    }

    throw new Error('Could not compress this image under 100 KB. Try a simpler image.');
  } finally {
    source.cleanup();
  }
}

export function formatCoverSizeKb(byteLength: number): string {
  const kb = byteLength / 1024;
  return kb < 10 ? `${kb.toFixed(1)} KB` : `${Math.round(kb)} KB`;
}
