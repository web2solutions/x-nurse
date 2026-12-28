// 035/T-038: stands in for the API in panel-drill.sh only, which tests the panel, not the product.
// It answers like the API: shared port, word of readiness, and an end after its open requests.
// `/v1/broken` fails, and writes the lines of spec 038, so that the panel has a request to follow.
const lines = (request: string) => {
  const base = {
    v: 1, at: new Date().toISOString(), request, correlation: null, route: 'GET /v1/broken', version: 'second', process: String(process.pid),
  };
  const step = {
    what: 'query', name: 'SELECT * FROM lab_foods WHERE id = $', startMs: 1, ms: 8, code: null,
  };
  [
    {
      ...base,
      kind: 'error',
      name: 'BackendError',
      code: 'store.away',
      place: 'packages/adapters/src/example.ts:12:7',
      message: 'The store did not answer.',
      status: 503,
      causes: [],
      meta: {},
      origin: 'request',
    },
    {
      ...base,
      kind: 'trace',
      method: 'GET',
      status: 500,
      ms: 30,
      steps: [step, {
        ...step, name: 'SELECT * FROM lab_people', startMs: 10, ms: 19, code: '57014',
      }],
      more: 0,
    },
  ].forEach((line) => process.stdout.write(`${JSON.stringify(line)}\n`));
};
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.API_PORT),
  reusePort: process.env.API_SHARED_PORT !== 'off',
  fetch: (request) => {
    if (new URL(request.url).pathname === '/v1/broken') {
      const code = crypto.randomUUID().replaceAll('-', '');
      lines(code);
      return new Response('{}', { status: 500, headers: { 'x-request-code': code } });
    }
    return new Response('ok', { status: request.method === 'GET' ? 200 : 405 });
  },
});
process.on('SIGINT', async () => {
  await server.stop();
  process.exit();
});
process.send?.('ready');
