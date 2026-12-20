import type { MealReaderPort } from '@x-nurse/application';
import { describe, expect, it } from 'bun:test';
import ClaudeMealReader from './claude-meal-reader';
import FirstMealReader from './first-meal-reader';
import type { HttpFetch } from './photo-reader-client';
import SeenFoods from './seen-foods';
import WorkersAiMealReader from './workers-ai-meal-reader';

const jpeg = Buffer.from('photo');
const foods = JSON.stringify({ foods: [{ name: 'Arroz', grams: 120, confidence: true }] });
const rice = [{ name: 'Arroz', grams: 120, confident: true }];

type Sent = { url: string; headers: Headers; body: Record<string, any> };

const answering = (body: unknown, status = 200, sent: Sent[] = []): HttpFetch => async (
  url,
  init,
) => {
  sent.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
  return new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  });
};

const claude = (body: unknown, status = 200, sent: Sent[] = []) => (
  new ClaudeMealReader(answering(body, status, sent), 'http://claude.test', 'claude-key'));
const free = (body: unknown, status = 200, sent: Sent[] = []) => (
  new WorkersAiMealReader(answering(body, status, sent), 'http://free.test/chat', 'free-key'));

describe('SeenFoods (021/FR-012)', () => {
  it('takes only names, grams, and confidence, even inside a code block', () => {
    const list = [
      {
        name: ' Arroz ', grams: 120, confidence: true, calories: 999,
      },
      { name: 'Feijão', grams: 'some' }, { name: ' ' }, { grams: 5 }, null, 'Ovo',
    ];
    expect(SeenFoods.parse(`\`\`\`json\n${JSON.stringify({ foods: list })}\n\`\`\``)).toEqual([
      { name: 'Arroz', grams: 120, confident: true },
      { name: 'Feijão', grams: null, confident: false },
    ]);
    expect(SeenFoods.parse('{"foods":[]}')).toEqual([]);
  });

  it('refuses an answer with no list of foods', () => {
    expect(() => SeenFoods.parse('{}')).toThrow('no list');
    expect(() => SeenFoods.parse('Não vejo comida.')).toThrow();
  });
});

describe('ClaudeMealReader (021/FR-010, FR-014)', () => {
  it('sends the picture and the instruction, and reads past the thinking', async () => {
    const sent: Sent[] = [];
    const answer = {
      stop_reason: 'end_turn',
      content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: foods }],
    };
    expect(await claude(answer, 200, sent).read(jpeg)).toEqual(rice);
    expect(sent).toHaveLength(1);
    const { url, headers, body } = sent[0]!;
    expect(url).toBe('http://claude.test/v1/messages');
    expect(headers.get('authorization')).toBe('Bearer claude-key');
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.messages).toEqual([{
      role: 'user',
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') },
        },
        { type: 'text', text: SeenFoods.instruction },
      ],
    }]);
  });

  it('throws once on a failure, a refusal, and a cut answer', async () => {
    const sent: Sent[] = [];
    await expect(claude({ error: { message: 'credit' } }, 400, sent).read(jpeg)).rejects.toThrow();
    await expect(claude({}, 529, sent).read(jpeg)).rejects.toThrow();
    expect(sent).toHaveLength(2);
    await expect(claude({ stop_reason: 'refusal', content: [] }).read(jpeg))
      .rejects.toThrow('refusal');
    await expect(claude({ stop_reason: 'max_tokens', content: [] }).read(jpeg))
      .rejects.toThrow('max_tokens');
  });
});

describe('WorkersAiMealReader (021/FR-017)', () => {
  it('sends the picture and the instruction to the open model', async () => {
    const sent: Sent[] = [];
    const answer = { choices: [{ message: { content: foods } }] };
    expect(await free(answer, 200, sent).read(jpeg)).toEqual(rice);
    const { url, headers, body } = sent[0]!;
    expect(url).toBe('http://free.test/chat');
    expect(headers.get('authorization')).toBe('Bearer free-key');
    expect(body.model).toBe(WorkersAiMealReader.model);
    expect(body.messages[0].content).toEqual([
      {
        type: 'image_url',
        image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` },
      },
      { type: 'text', text: SeenFoods.instruction },
    ]);
  });

  it('throws when the day has no allocation left or the answer has no text', async () => {
    await expect(free({}, 429).read(jpeg)).rejects.toThrow('429');
    await expect(free({}).read(jpeg)).rejects.toThrow('no text');
  });
});

describe('FirstMealReader (021/FR-017)', () => {
  it('asks the next reader only when the one before cannot answer', async () => {
    const asked: string[] = [];
    const reader = (name: string, works: boolean): MealReaderPort => ({
      read: async () => {
        asked.push(name);
        if (!works) {
          throw new Error(name);
        }
        return rice;
      },
    });
    expect(await new FirstMealReader([reader('a', true), reader('b', true)]).read(jpeg))
      .toEqual(rice);
    expect(asked).toEqual(['a']);
    expect(await new FirstMealReader([reader('c', false), reader('d', true)]).read(jpeg))
      .toEqual(rice);
    await expect(new FirstMealReader([reader('e', false), reader('f', false)]).read(jpeg))
      .rejects.toThrow('f');
    expect(asked).toEqual(['a', 'c', 'd', 'e', 'f']);
  });
});
