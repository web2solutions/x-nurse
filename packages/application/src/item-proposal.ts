import type { QuantityMode } from './inventory-ports';
import { maxFileBytes } from './progress-book';

/** What the label-photo adapter reads from the image (001/FR-027, decision 0029). */
export type LabelReading = {
  productName: string;
  quantityMode: QuantityMode;
  totalMg: number | null;
  concentrationMgPerMl: number | null;
  volumeMl: number | null;
  needsReconstitution: boolean;
  /** The adapter's own low-confidence indication. */
  confidence: boolean;
};

/**
 * The label-photo extraction port (001/FR-027, decision 0029). The API container holds the
 * only adapter; the client never calls a model, and only the label image bytes ever leave
 * the server, only at proposal time, only through this port.
 */
export interface LabelReaderPort {
  read(input: { contentType: string; bytes: Buffer }): Promise<LabelReading>;
}

export type ItemProposalRefusal = 'file_type' | 'file_too_large';

export type ItemProposalAnswer =
  | { status: 'ok'; value: ItemProposalView }
  | { status: 'refused'; code: ItemProposalRefusal }
  /** No adapter is configured or the adapter failed: the endpoint fails closed, never a
   * fabricated proposal (decision 0029, constitution IX). */
  | { status: 'unavailable' };

export type ItemProposalView = LabelReading & {
  /** In-process poor-image warning code; null when the image looks fine. */
  qualityWarning: string | null;
  /** NFR-004: the proposal exists only in the response. */
  saved: false;
};

export const labelPhotoContentTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** A label photo under 4 KB carries no readable detail; anything below is warned about. */
const poorImageFloorBytes = 4 * 1024;
/** Below this many pixels a label photo is warned about and still processed (001/FR-027). */
const poorImageFloorPixels = 640 * 480;

/** `{ width, height }` of a JPEG or PNG read in-process; null when the header does not say. */
const imageSizeOf = (bytes: Buffer): { width: number; height: number } | null => {
  if (bytes.length > 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) {
        return null;
      }
      const marker = bytes[at + 1]!;
      const isFrame = marker >= 0xc0 && marker <= 0xcf
        && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) {
        return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
      }
      at += 2 + bytes.readUInt16BE(at + 2);
    }
  }
  return null;
};

/** The in-process poor-image warning (001/FR-027): computed here, independent of the adapter. */
const qualityWarningOf = (bytes: Buffer): string | null => {
  if (bytes.length < poorImageFloorBytes) {
    return 'image_too_small';
  }
  const size = imageSizeOf(bytes);
  return size !== null && size.width * size.height < poorImageFloorPixels ? 'image_low_resolution' : null;
};

const positive = (value: unknown): value is number => (
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1_000_000
);

/**
 * The label-photo item proposal (001/FR-027, AC-027.1, NFR-004; plan 001 §11, decision 0029).
 * The photo is read behind the port, the poor-image warning is computed in-process, and the
 * answer is a proposal only: nothing is stored and the form saves through the existing
 * inventory creation. Without an adapter the answer is `unavailable` — fail closed.
 */
export default class ItemProposal {
  readonly #reader: LabelReaderPort | null;

  constructor(reader: LabelReaderPort | null) {
    this.#reader = reader;
  }

  async propose(input: {
    contentType: string;
    dataBase64: string;
  }): Promise<ItemProposalAnswer> {
    const knownType = labelPhotoContentTypes.some((type) => type === input.contentType);
    if (!knownType) {
      return { status: 'refused', code: 'file_type' };
    }
    let bytes: Buffer;
    try {
      bytes = Buffer.from(input.dataBase64, 'base64');
    } catch {
      // Expected: the caller sent text that is not base64.
      return { status: 'refused', code: 'file_type' };
    }
    if (bytes.length === 0 || bytes.length > maxFileBytes) {
      return { status: 'refused', code: 'file_too_large' };
    }
    if (this.#reader === null) {
      return { status: 'unavailable' };
    }
    let reading: LabelReading;
    try {
      reading = await this.#reader.read({ contentType: input.contentType, bytes });
    } catch {
      // Expected: the member types the item. The watch of the reader keeps the error.
      return { status: 'unavailable' };
    }
    return {
      status: 'ok',
      value: {
        productName: reading.productName.trim().slice(0, 160),
        quantityMode: reading.quantityMode,
        totalMg: positive(reading.totalMg) ? reading.totalMg : null,
        concentrationMgPerMl: positive(reading.concentrationMgPerMl)
          ? reading.concentrationMgPerMl
          : null,
        volumeMl: positive(reading.volumeMl) ? reading.volumeMl : null,
        needsReconstitution: reading.needsReconstitution === true,
        confidence: reading.confidence === true,
        qualityWarning: qualityWarningOf(bytes),
        saved: false,
      },
    };
  }
}
