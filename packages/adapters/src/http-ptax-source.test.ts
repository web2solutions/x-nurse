import { describe, expect, it } from 'bun:test';
import HttpPtaxSource from './http-ptax-source';

function bulletins(rows: object[]): Response {
  return new Response(JSON.stringify({ value: rows }), { status: 200 });
}

describe('http ptax source', () => {
  it('reads the newest bulletin sold rate and its Brasília time (002/FR-012)', async () => {
    const calls: string[] = [];
    const source = new HttpPtaxSource(async (url) => {
      calls.push(url);
      return bulletins([
        { cotacaoCompra: 5.4, cotacaoVenda: 5.4321, dataHoraCotacao: '2026-12-12 13:11:00.42' },
        { cotacaoCompra: 5.3, cotacaoVenda: 5.3444, dataHoraCotacao: '2026-12-12 11:11:00.42' },
      ]);
    });
    const quote = await source.latest();
    expect(quote).toEqual({ value: 5.4321, at: new Date('2026-12-12T13:11:00.42-03:00') });
    const [url] = calls;
    expect(url).toContain('CotacaoDolarPeriodo(dataInicial=@di,dataFinalCotacao=@df)?');
    expect(url).toContain(encodeURIComponent('dataHoraCotacao desc'));
    expect(url).toMatch(/@di='\d{2}-\d{2}-\d{4}'/u);
  });

  it('honours a custom endpoint and reads null when the source fails or answers empty', async () => {
    const source = new HttpPtaxSource(
      async () => new Response('unavailable', { status: 503 }),
      'http://127.0.0.1:3210/ptax',
    );
    expect(await source.latest()).toBeNull();

    const empty = new HttpPtaxSource(async (url) => {
      expect(url.startsWith('http://127.0.0.1:3210/ptax(dataInicial=@di,')).toBe(true);
      return bulletins([]);
    }, 'http://127.0.0.1:3210/ptax/');
    expect(await empty.latest()).toBeNull();
  });

  it('reads null on a malformed body or an unreasonable rate', async () => {
    const malformed = new HttpPtaxSource(async () => bulletins([
      { cotacaoVenda: '5.1', dataHoraCotacao: '2026-12-12 13:11:00.42' },
    ]));
    expect(await malformed.latest()).toBeNull();

    const noTime = new HttpPtaxSource(async () => bulletins([
      { cotacaoVenda: 5.1, dataHoraCotacao: 'ontem' },
    ]));
    expect(await noTime.latest()).toBeNull();

    const free = new HttpPtaxSource(async () => new Response('not json', { status: 200 }));
    expect(await free.latest()).toBeNull();
  });
});

it('002/FR-012 withholds rates for unreachable or malformed bulletins', async () => {
  const unavailable = new HttpPtaxSource(async () => { throw new Error('unreachable'); });
  const invalid = new HttpPtaxSource(async () => Response.json({ value: {} }));
  const undated = new HttpPtaxSource(async () => bulletins([
    { cotacaoVenda: 5.1, dataHoraCotacao: 123 },
  ]));
  expect(await unavailable.latest()).toBeNull();
  expect(await invalid.latest()).toBeNull();
  expect(await undated.latest()).toBeNull();
});
