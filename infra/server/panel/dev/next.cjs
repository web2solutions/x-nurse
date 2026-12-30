// 040/FR-030: the site of the laboratory. As the real one, it writes how many of its pages are ready.
const { createServer } = require('node:http');
const { writeFileSync, renameSync, existsSync } = require('node:fs');

const server = createServer((request, response) => response.end('ok'));
server.listen({ host: '127.0.0.1', port: Number(process.argv.at(-1)), reusePort: true });
process.on('SIGINT', () => server.close(() => process.exit()));
const directory = process.env.SITE_PAGES_DIR;
const total = 1930;
let done = process.env.SITE_PAGES_TRIAL === 'on' ? 0 : total;
const write = () => {
  if (!directory || !existsSync(directory)) return;
  const complete = done >= total;
  const at = new Date().toISOString();
  writeFileSync(`${directory}/.state.json.new`, JSON.stringify({
    complete, pages: total, running: complete ? null : { done, total }, last: { pages: total, seconds: 24, finishedAt: at }, lastFullAt: at, failures: [],
  }));
  renameSync(`${directory}/.state.json.new`, `${directory}/.state.json`);
};
write();
const timer = setInterval(() => {
  done = Math.min(total, done + 80);
  write();
  if (done === total) clearInterval(timer);
}, 1000);
