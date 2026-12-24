import ApiError from './api-error.ts';

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** One authenticated JSON service. Every answer outside 2xx is an error (026/FR-003). */
export default class JsonApi {
  constructor(
    private readonly origin: string,
    private readonly headers: Record<string, string>,
    private readonly fetcher: Fetch = fetch,
  ) {}

  async request(method: string, route: string, body?: unknown): Promise<unknown> {
    const response = await this.fetcher(`${this.origin}${route}`, {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...this.headers },
      signal: AbortSignal.timeout(30_000),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new ApiError(response.status, method, route);
    const text = await response.text();
    return text ? JSON.parse(text) : undefined;
  }

  get(route: string): Promise<unknown> {
    return this.request('GET', route);
  }
}
