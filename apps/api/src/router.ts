export type ApiRequest = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;
  remoteAddress?: string;
};

export type ApiResponse = {
  status: number;
  body: unknown;
  headers?: Record<string, string | string[]>;
};

export type Handler = (request: ApiRequest) => Promise<ApiResponse>;

/** Maps a method and an exact path to its controller; anything else is 404 or 405. */
export default class Router {
  readonly #routes = new Map<string, Map<string, Handler>>();

  add(method: string, path: string, handler: Handler): this {
    const methods = this.#routes.get(path) ?? new Map<string, Handler>();
    methods.set(method.toUpperCase(), handler);
    this.#routes.set(path, methods);
    return this;
  }

  async handle(request: ApiRequest): Promise<ApiResponse> {
    const methods = this.#routes.get(request.path);
    if (!methods) {
      return { status: 404, body: { code: 'not_found', fields: [] } };
    }
    const handler = methods.get(request.method.toUpperCase());
    if (!handler) {
      return { status: 405, body: { code: 'method_not_allowed', fields: [] } };
    }
    return handler(request);
  }
}
