/**
 * Client-side downscale of the label photo (001/FR-027, XNU-200): a phone photo is 2-5 MB,
 * past the 1 MiB envelope of the proposal route, so the read fails before it starts. The
 * photo is re-encoded here — longest side 1600 px, JPEG 0.85 — small enough for the route
 * and still readable by the extraction model. Photos already small pass through untouched.
 */

import { labelPhotoContentTypes } from '@x-nurse/contracts';

/** Longest side of the re-encoded photo; well above the server's 640×480 quality floor. */
export const labelPhotoMaxSide = 1600;

/** JPEG quality of the re-encode; a vial label stays readable far below this. */
export const labelPhotoJpegQuality = 0.85;

/** A file under this size goes to the API as it is — no re-encode, no quality loss. */
export const labelPhotoPassthroughBytes = 700 * 1024;

export type LabelPhotoContentType = (typeof labelPhotoContentTypes)[number];

export type LabelPhotoUpload = { contentType: LabelPhotoContentType; dataBase64: string };

/** The contract's image types as a runtime guard for a file the browser handed us. */
const knownLabelPhotoType = (type: string): LabelPhotoContentType | null => {
  const known = (labelPhotoContentTypes as readonly string[]).includes(type);
  return known ? (type as LabelPhotoContentType) : null;
};

/** The re-encoded dimensions for a photo of `width`×`height` (pure, unit-tested). */
export const downscaleTarget = (
  width: number,
  height: number,
  maxSide: number = labelPhotoMaxSide,
): { width: number; height: number } => {
  const longest = Math.max(width, height);
  if (longest <= maxSide) {
    return { width, height };
  }
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

/** A blob as base64, without the data URL prefix (the lab upload shape, 001/FR-040). */
const blobBase64 = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(new Error('read_failed'));
  reader.readAsDataURL(blob);
});

const canvasJpeg = (
  bitmap: ImageBitmap,
  maxSide = labelPhotoMaxSide,
  quality = labelPhotoJpegQuality,
): Promise<Blob> => {
  const target = downscaleTarget(bitmap.width, bitmap.height, maxSide);
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (context === null) {
    return Promise.reject(new Error('canvas_unavailable'));
  }
  context.drawImage(bitmap, 0, 0, target.width, target.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob === null ? reject(new Error('encode_failed')) : resolve(blob)),
      'image/jpeg',
      quality,
    );
  });
};

/**
 * The label photo ready for the proposal route: the original file when it already fits,
 * otherwise a downscaled JPEG re-encode (XNU-200). The content type of the answer tells the
 * API which one it got.
 */
export const readLabelPhoto = async (file: File): Promise<LabelPhotoUpload> => {
  if (file.size <= labelPhotoPassthroughBytes) {
    const contentType = knownLabelPhotoType(file.type);
    if (contentType !== null) {
      return { contentType, dataBase64: await blobBase64(file) };
    }
  }
  const bitmap = await createImageBitmap(file);
  try {
    const jpeg = await canvasJpeg(bitmap);
    return { contentType: 'image/jpeg', dataBase64: await blobBase64(jpeg) };
  } finally {
    bitmap.close();
  }
};

/**
 * A photo drawn again as JPEG, always, so none of the data the camera wrote goes along
 * (021/FR-014). A picture too detailed for `maxBytes` is drawn once more with less quality.
 */
export const redrawPhoto = async (
  file: File,
  { maxSide, maxBytes }: { maxSide: number; maxBytes: number },
): Promise<string> => {
  const bitmap = await createImageBitmap(file);
  try {
    const first = await canvasJpeg(bitmap, maxSide);
    const photo = first.size <= maxBytes ? first : await canvasJpeg(bitmap, maxSide, 0.5);
    return await blobBase64(photo);
  } finally {
    bitmap.close();
  }
};
