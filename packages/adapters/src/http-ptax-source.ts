import type { RateSource, SourceQuote } from '@x-nurse/application';

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

/** The official OData endpoint of the dollar bulletins, without its query. */
const defaultEndpoint = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata'
  + '/CotacaoDolarPeriodo';

/**
 * The Central Bank PTAX client (002/FR-012): the dollar bulletins of a window of days, newest
 * first, and the sold rate — what a BRL price pays. Bulletin times are official Brasília time
 * (UTC-03:00, no daylight saving). Any failure — timeout, non-200 answer, empty or malformed
 * body — reads as null, and the refresh job keeps the last rate and its time.
 */
export default class HttpPtaxSource implements RateSource {
  readonly #fetchImpl: HttpFetch;

  readonly #endpoint: string;

  readonly #timeoutMs: number;

  readonly #windowDays: number;

  constructor(fetchImpl: HttpFetch, endpoint: string = defaultEndpoint, timeoutMs = 10_000) {
    this.#fetchImpl = fetchImpl;
    this.#endpoint = endpoint.replace(/\?.*$/u, '').replace(/\/+$/u, '');
    this.#timeoutMs = timeoutMs;
    this.#windowDays = 7;
  }

  async latest(): Promise<SourceQuote | null> {
    const end = new Date();
    const start = new Date(end.getTime() - this.#windowDays * 86_400_000);
    const day = (at: Date): string => {
      const month = String(at.getMonth() + 1).padStart(2, '0');
      const date = String(at.getDate()).padStart(2, '0');
      return `${month}-${date}-${at.getFullYear()}`;
    };
    const query = '$top=100'
      + `&$orderby=${encodeURIComponent('dataHoraCotacao desc')}`
      + '&$format=json'
      + `&$select=${encodeURIComponent('cotacaoCompra,cotacaoVenda,dataHoraCotacao')}`
      + `&@di=${encodeURIComponent(`'${day(start)}'`)}`
      + `&@df=${encodeURIComponent(`'${day(end)}'`)}`;
    let answer: Response;
    try {
      answer = await this.#fetchImpl(
        `${this.#endpoint}(dataInicial=@di,dataFinalCotacao=@df)?${query}`,
        { signal: AbortSignal.timeout(this.#timeoutMs) },
      );
    } catch {
      // Expected: the last rate stays. A call without an answer is kept by its step.
      return null;
    }
    if (!answer.ok) {
      return null;
    }
    // Expected: a bulletin that is not JSON is read as none, and the last rate stays.
    const body: unknown = await answer.json().catch(() => null);
    if (typeof body !== 'object' || body === null) {
      return null;
    }
    const rows = (body as { value?: unknown }).value;
    if (!Array.isArray(rows)) {
      return null;
    }
    const [first] = rows;
    if (typeof first !== 'object' || first === null) {
      return null;
    }
    const { cotacaoVenda, dataHoraCotacao } = first as Record<string, unknown>;
    if (typeof cotacaoVenda !== 'number' || !Number.isFinite(cotacaoVenda)
      || cotacaoVenda <= 0 || cotacaoVenda >= 1000) {
      return null;
    }
    if (typeof dataHoraCotacao !== 'string') {
      return null;
    }
    const at = HttpPtaxSource.#bulletinTime(dataHoraCotacao);
    if (at === null) {
      return null;
    }
    return { value: cotacaoVenda, at };
  }

  /** `"2026-12-12 13:11:00.42"` is Brasília time; the bulletins never use another zone. */
  static #bulletinTime(raw: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/u.test(raw)) {
      return null;
    }
    const at = new Date(`${raw.replace(' ', 'T')}-03:00`);
    return Number.isNaN(at.getTime()) ? null : at;
  }
}
