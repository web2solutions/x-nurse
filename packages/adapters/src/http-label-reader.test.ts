import { describe, expect, it } from 'bun:test';
import HttpLabelReader from './http-label-reader';

// 001/FR-027, decision 0029: the HTTP label-reader adapter posts only the image bytes and
// maps a valid answer; every failure mode throws so the use case fails closed.

const imageBytes = Buffer.from('fake-image-bytes');

const answerOf = (body: unknown, status = 200) => async (_url: string, init: RequestInit) => {
  const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
  expect(String(init.headers && (init.headers as Record<string, string>).authorization)).toBe('Bearer test-key');
  expect(sent.contentType).toBe('image/png');
  expect(sent.dataBase64).toBe(imageBytes.toString('base64'));
  return new Response(JSON.stringify(body), { status });
};

describe('http label reader (001/FR-027, decision 0029)', () => {
  it('posts the image bytes and maps the reading', async () => {
    const reader = new HttpLabelReader(
      answerOf({
        productName: 'Exemplo 10 mg',
        quantityMode: 'mass',
        totalMg: 10,
        concentrationMgPerMl: null,
        volumeMl: null,
        needsReconstitution: true,
        confidence: false,
      }),
      'http://reader.test/extract',
      'test-key',
    );
    await expect(reader.read({ contentType: 'image/png', bytes: imageBytes })).resolves.toEqual({
      productName: 'Exemplo 10 mg',
      quantityMode: 'mass',
      totalMg: 10,
      concentrationMgPerMl: null,
      volumeMl: null,
      needsReconstitution: true,
      confidence: false,
    });
  });

  it('throws on a non-200 answer, a malformed body, and unusable fields', async () => {
    const down = new HttpLabelReader(answerOf({}, 503), 'http://reader.test', 'test-key');
    await expect(down.read({ contentType: 'image/png', bytes: imageBytes })).rejects.toThrow('503');
    const malformed = new HttpLabelReader(
      async () => new Response('not json'),
      'http://reader.test',
      'test-key',
    );
    await expect(malformed.read({ contentType: 'image/png', bytes: imageBytes })).rejects.toThrow();
    const noMode = new HttpLabelReader(
      answerOf({ productName: 'X' }),
      'http://reader.test',
      'test-key',
    );
    await expect(noMode.read({ contentType: 'image/png', bytes: imageBytes })).rejects.toThrow();
    const blankName = new HttpLabelReader(
      answerOf({ productName: '   ', quantityMode: 'mass' }),
      'http://reader.test',
      'test-key',
    );
    await expect(blankName.read({ contentType: 'image/png', bytes: imageBytes })).rejects.toThrow();
  });

  it('throws when the fetch itself fails', async () => {
    const reader = new HttpLabelReader(
      async () => { throw new Error('network down'); },
      'http://reader.test',
      'test-key',
    );
    await expect(reader.read({ contentType: 'image/png', bytes: imageBytes })).rejects.toThrow('network down');
  });
});
