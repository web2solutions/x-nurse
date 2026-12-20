import { describe, expect, it } from 'bun:test';
import HttpMealReader from './http-meal-reader';

const jpeg = Buffer.from('photo');

const reader = (body: string, status = 200, sent: unknown[] = []) => new HttpMealReader(
  async (url, init) => {
    sent.push([url, init.headers, JSON.parse(String(init.body))]);
    return new Response(body, { status });
  },
  'http://reader.test/meal',
  'test-key',
);

describe('HttpMealReader (021/FR-012, FR-014)', () => {
  it('sends the picture alone and takes only names, grams, and confidence', async () => {
    const sent: unknown[] = [];
    const answer = JSON.stringify({
      foods: [
        {
          name: ' Arroz ', grams: 120, confidence: true, calories: 999,
        },
        { name: 'Feijão', grams: 'some' },
        { name: ' ' }, { grams: 5 }, null, 'Ovo',
      ],
    });
    expect(await reader(answer, 200, sent).read(jpeg)).toEqual([
      { name: 'Arroz', grams: 120, confident: true },
      { name: 'Feijão', grams: null, confident: false },
    ]);
    expect(sent).toEqual([[
      'http://reader.test/meal',
      { 'content-type': 'application/json', authorization: 'Bearer test-key' },
      { contentType: 'image/jpeg', dataBase64: jpeg.toString('base64') },
    ]]);
  });

  it('throws on a failure or an answer without a list', async () => {
    await expect(reader('{}', 503).read(jpeg)).rejects.toThrow('503');
    await expect(reader('not json').read(jpeg)).rejects.toThrow('malformed');
    await expect(reader('{}').read(jpeg)).rejects.toThrow('no list');
  });
});
