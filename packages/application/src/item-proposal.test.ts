import { describe, expect, it } from 'bun:test';
import ItemProposal, { type LabelReading, type LabelReaderPort } from './item-proposal';

// 001/FR-027, AC-027.1, NFR-004 (plan 001 §11, decision 0029): the label photo becomes a
// proposal — the field mapping, the in-process poor-image warning, and the fail-closed path
// when no adapter is configured.

/** A real 1×1 PNG (68 bytes): under every quality floor. */
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** JPEG header bytes standing in for a 100×100 photo (`FF D8`, then SOF0 with 100×100),
 * padded above the 4 KB byte floor: the byte floor passes, the pixel floor warns. */
const lowResJpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0x64]),
  Buffer.alloc(5 * 1024, 7),
]);

/** PNG header bytes standing in for a 2048×2048 photo, padded past the byte floor: no warning. */
const largePng = Buffer.concat([
  (() => {
    const header = Buffer.alloc(24);
    tinyPng.copy(header, 0, 0, 16);
    header.writeUInt32BE(2048, 16);
    header.writeUInt32BE(2048, 20);
    return header;
  })(),
  Buffer.alloc(5 * 1024, 7),
]);

const reading: LabelReading = {
  productName: 'Exemplo 10 mg',
  quantityMode: 'mass',
  totalMg: 10,
  concentrationMgPerMl: null,
  volumeMl: null,
  needsReconstitution: true,
  confidence: false,
};

const readerOf = (answer: LabelReading): LabelReaderPort => ({
  read: () => Promise.resolve(answer),
});

const asBase64 = (bytes: Buffer) => bytes.toString('base64');

describe('item proposal (001/FR-027)', () => {
  it('answers the reading as an unsaved proposal with the literal saved false', async () => {
    const proposal = new ItemProposal(readerOf(reading));
    const answer = await proposal.propose({
      contentType: 'image/png',
      dataBase64: asBase64(largePng),
    });
    expect(answer.status).toBe('ok');
    if (answer.status !== 'ok') {
      return;
    }
    expect(answer.value).toEqual({
      ...reading,
      qualityWarning: null,
      saved: false,
    });
  });

  it('warns in-process when the image looks poor and still processes it', async () => {
    const proposal = new ItemProposal(readerOf({ ...reading, confidence: true }));
    const answer = await proposal.propose({
      contentType: 'image/png',
      dataBase64: asBase64(tinyPng),
    });
    expect(answer.status).toBe('ok');
    if (answer.status !== 'ok') {
      return;
    }
    expect(answer.value.qualityWarning).toBe('image_too_small');
    expect(answer.value.confidence).toBe(true);
    expect(answer.value.saved).toBe(false);
  });

  it('warns for a low-resolution image even above the byte floor', async () => {
    const proposal = new ItemProposal(readerOf(reading));
    const answer = await proposal.propose({
      contentType: 'image/jpeg',
      dataBase64: asBase64(lowResJpeg),
    });
    expect(answer.status).toBe('ok');
    if (answer.status !== 'ok') {
      return;
    }
    expect(answer.value.qualityWarning).toBe('image_low_resolution');
  });

  it('fails closed when no adapter is configured — never a fabricated proposal', async () => {
    const proposal = new ItemProposal(null);
    const answer = await proposal.propose({
      contentType: 'image/png',
      dataBase64: asBase64(largePng),
    });
    expect(answer).toEqual({ status: 'unavailable' });
  });

  it('fails closed when the adapter throws', async () => {
    const proposal = new ItemProposal({
      read: () => Promise.reject(new Error('provider down')),
    });
    const answer = await proposal.propose({
      contentType: 'image/png',
      dataBase64: asBase64(largePng),
    });
    expect(answer).toEqual({ status: 'unavailable' });
  });

  it('refuses a non-image content type and an empty or oversized file', async () => {
    const proposal = new ItemProposal(readerOf(reading));
    const asPdf = await proposal.propose({
      contentType: 'application/pdf',
      dataBase64: asBase64(largePng),
    });
    expect(asPdf).toEqual({ status: 'refused', code: 'file_type' });
    const empty = await proposal.propose({ contentType: 'image/png', dataBase64: '' });
    expect(empty).toEqual({ status: 'refused', code: 'file_too_large' });
    const oversized = await proposal.propose({
      contentType: 'image/png',
      dataBase64: Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64'),
    });
    expect(oversized).toEqual({ status: 'refused', code: 'file_too_large' });
  });

  it('sanitizes adapter numbers that are not usable quantities', async () => {
    const proposal = new ItemProposal(readerOf({
      ...reading,
      totalMg: -4,
      concentrationMgPerMl: Number.NaN,
      volumeMl: 2,
    }));
    const answer = await proposal.propose({
      contentType: 'image/png',
      dataBase64: asBase64(largePng),
    });
    expect(answer.status).toBe('ok');
    if (answer.status !== 'ok') {
      return;
    }
    expect(answer.value.totalMg).toBeNull();
    expect(answer.value.concentrationMgPerMl).toBeNull();
    expect(answer.value.volumeMl).toBe(2);
  });
});

it('001/FR-027 follows JPEG segments and only warns about dimensions when known', async () => {
  const label = { ...reading, concentrationMgPerMl: 2.5, volumeMl: 4 };
  const proposal = new ItemProposal(readerOf(label));
  const jpeg = Buffer.concat([
    lowResJpeg.subarray(0, 2), Buffer.from([0xff, 0xe0, 0, 4, 1, 0]), lowResJpeg.subarray(2),
  ]);
  expect(await proposal.propose({ contentType: 'image/jpeg', dataBase64: asBase64(jpeg) }))
    .toEqual({ status: 'ok', value: { ...label, qualityWarning: 'image_low_resolution', saved: false } });
  const malformed = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(5000)]);
  const expected = { status: 'ok', value: { ...label, qualityWarning: null, saved: false } } as const;
  const dataBase64 = asBase64(malformed);
  expect(await proposal.propose({ contentType: 'image/jpeg', dataBase64 })).toEqual(expected);
  expect(await proposal.propose({ contentType: 'image/webp', dataBase64 })).toEqual(expected);
});
