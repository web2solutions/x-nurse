import type { AnalyteInput } from './lab-book';

/** What the automatic reading of a lab file proposes (001/FR-040). */
export type LabReading = { collectedOn: string | null; values: AnalyteInput[] };

export interface LabReaderPort {
  read(input: { contentType: string; bytes: Buffer }): LabReading;
}

/** The FlateDecode decompression, an infrastructure detail the adapters supply. */
export interface StreamInflater {
  inflate(bytes: Buffer): Buffer;
}

const maxReadValues = 40;

/**
 * One reading line: an analyte name, a number, and a unit — `Colesterol total: 185 mg/dL`.
 * The name keeps letters, spaces, and a few marks; the unit starts with a letter, µ, or %.
 */
const readingLine = /([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ .()/%-]{1,38}?)\s*[:\-–]\s*(\d{1,7}(?:[.,]\d{1,4})?)\s*([A-Za-zµμ%][A-Za-zµμ0-9/^.,-]{0,14})(?![\w/%])/gu;

const isoDay = /(\d{4})-(\d{2})-(\d{2})/u;
const localDay = /(\d{2})\/(\d{2})\/(\d{4})/u;

const valuesIn = (text: string): AnalyteInput[] => [...text.matchAll(readingLine)].reduce(
  (values: AnalyteInput[], match) => {
    const [, rawName, rawValue, rawUnit] = match;
    if (!rawName || !rawValue || !rawUnit || values.length >= maxReadValues) {
      return values;
    }
    const analyte = rawName.trim().replace(/\s+/gu, ' ');
    const unit = rawUnit.trim();
    // A name without a single letter pair is stream noise, not an analyte.
    if (!/[A-Za-zÀ-ÖØ-öø-ÿ]{2}/u.test(analyte)) {
      return values;
    }
    const duplicate = values.some(
      (entry) => entry.analyte === analyte && entry.value === rawValue && entry.unit === unit,
    );
    return duplicate ? values : [...values, { analyte, value: rawValue, unit }];
  },
  [],
);

const dayIn = (text: string): string | null => {
  const [, year, month, day] = isoDay.exec(text) ?? [];
  if (year && month && day) {
    return `${year}-${month}-${day}`;
  }
  const [, localDayPart, localMonth, localYear] = localDay.exec(text) ?? [];
  return localDayPart && localMonth && localYear
    ? `${localYear}-${localMonth}-${localDayPart}`
    : null;
};

/** The `( … )` literals of a content stream, with the usual escapes undone. */
const literalsIn = (stream: string): string => [...stream.matchAll(/\(((?:\\.|[^\\()])*)\)/gu)]
  .map((match) => (match[1] ?? '')
    .replace(/\\([nrtbf()\\])/gu, '$1')
    .replace(/\\(\d{1,3})/gu, (all, code: string) => {
      const value = parseInt(code, 8);
      return value >= 32 && value < 256 ? String.fromCharCode(value) : all;
    }))
  .join('\n');

/** The text of a PDF: every literal string of every content stream, inflated when needed. */
const pdfTextOf = (bytes: Buffer, inflate: (body: Buffer) => Buffer): string => {
  const raw = bytes.toString('latin1');
  const streamStart = /stream\r?\n/gu;
  return [...raw.matchAll(streamStart)].map((mark) => {
    const from = mark.index + mark[0].length;
    const end = raw.indexOf('endstream', from);
    if (end === -1) {
      return '';
    }
    const body = bytes.subarray(from, end);
    try {
      return literalsIn(inflate(body).toString('latin1'));
    } catch {
      // Expected: this part of the file is not compressed.
      return literalsIn(body.toString('latin1'));
    }
  }).join('\n');
};

/**
 * The local lab reader (001/FR-040, 002/FR-014): the reading is produced on our own backend
 * and health content is never sent to an outside model. A PDF yields the text of its content
 * streams — FlateDecode streams are inflated first — and the reading lines are parsed from
 * it. A photo has no embedded text we can read locally, so it proposes no values; the person
 * still confirms or edits everything before anything becomes a result.
 */
export default class LabReader implements LabReaderPort {
  readonly #inflater: StreamInflater;

  constructor(inflater: StreamInflater) {
    this.#inflater = inflater;
  }

  read(input: { contentType: string; bytes: Buffer }): LabReading {
    const text = input.contentType === 'application/pdf'
      ? pdfTextOf(input.bytes, (body) => this.#inflater.inflate(body))
      : '';
    return { collectedOn: dayIn(text), values: valuesIn(text) };
  }
}
