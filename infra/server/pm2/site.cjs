// 035/FR-016: one instance of the public site under PM2.
const { randomUUID } = require('node:crypto');
const { realpathSync } = require('node:fs');
const { Server } = require('node:http');
const { createRequire } = require('node:module');
const path = require('node:path');
const idleExit = require('./idle-exit.cjs');

process.loadEnvFile('/etc/xnurse/site.env');
require('../../../tools/tooling/application-runtime.cjs');

const site = path.resolve(__dirname, '../../../apps/site');
const port = process.env.PORT;
process.env.NODE_ENV = 'production';

// 039/FR-001: the release command gives each version a directory for its pages. One instance keeps them.
if (Number(process.env.NODE_APP_INSTANCE ?? 0) === 0) {
  try {
    process.env.SITE_PAGES_DIR = realpathSync(path.resolve(__dirname, '../../../pages'));
  } catch {
    // Without the directory, nginx asks this program for every page.
  }
}

// Next has no word for PM2, so this one is sent when the site answers. During a reload the former
// instance listens on the same port, and the system chooses who gets a connection. So the request
// carries a name that only this process knows, and it counts only when this process answers it. The
// generator of the public pages asks with the same name, and reads it in the answer (own-site.ts).
const header = 'x-xnurse-instance';
const name = randomUUID();
process.env.SITE_INSTANCE = name;
const { emit } = Server.prototype;
// The unit that the socket starts says how long to wait. Without it, the program stays up. The
// requests of the generator do not count: what it does is known by `busy`.
const idleSeconds = Number(process.env.SITE_IDLE_EXIT_SECONDS ?? 0);
const opened = idleSeconds > 0 && idleExit({
  seconds: idleSeconds,
  busy: () => globalThis[Symbol.for('x-coach.static-pages')]?.busy() ?? false,
  end: () => process.exit(0),
});
let ready = false;
Server.prototype.emit = function observe(event, request, response) {
  if (event === 'request' && request.headers[header] === name) {
    response.setHeader(header, name);
    if (!ready) response.once('finish', () => { ready = response.statusCode === 200; });
  }
  if (opened && event === 'request' && request.headers[header] !== name) opened(response);
  return emit.apply(this, arguments);
};
const ask = () => fetch(`http://127.0.0.1:${port}/robots.txt`, {
  headers: { [header]: name, connection: 'close' }, keepalive: false,
}).then((answer) => answer.arrayBuffer()).catch(() => {}).then(() => {
  if (!ready) {
    setTimeout(ask, 100);
    return;
  }
  process.send?.('ready');
});

process.argv = [
  process.argv[0],
  createRequire(path.join(site, 'package.json')).resolve('next/dist/bin/next'),
  'start', site, '--hostname', '127.0.0.1', '--port', port,
];
require(process.argv[1]);
ask();
