// 035/T-038: stands in for Next in panel-drill.sh only. The arguments are the ones of pm2/site.cjs.
const { createServer } = require('node:http');

const server = createServer((request, response) => response.end('ok'));
const port = Number(process.argv.at(-1));
server.listen({ host: '127.0.0.1', port, reusePort: true });
process.on('SIGINT', () => server.close(() => process.exit()));
