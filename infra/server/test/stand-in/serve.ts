// 035/T-038: stands in for the API in panel-drill.sh only, which tests the panel, not the product.
// It answers like the API: shared port, word of readiness, and an end after its open requests.
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.API_PORT),
  reusePort: process.env.API_SHARED_PORT !== 'off',
  fetch: (request) => new Response('ok', { status: request.method === 'GET' ? 200 : 405 }),
});
process.on('SIGINT', async () => {
  await server.stop();
  process.exit();
});
process.send?.('ready');
