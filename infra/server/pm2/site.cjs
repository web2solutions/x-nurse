// 035/FR-016 (plan 2.15): the public site, run only to make pages. xnurse-site.socket starts it.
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

// 039/FR-001: the release command gives each version a directory for its pages.
try {
  process.env.SITE_PAGES_DIR = realpathSync(path.resolve(__dirname, '../../../pages'));
} catch {
  // Without the directory, no page is kept.
}

// The generator of the public pages asks its own process with a name that only it knows, and reads it in
// the answer (own-site.ts).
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
Server.prototype.emit = function observe(event, request, response) {
  if (event === 'request') {
    if (request.headers[header] === name) response.setHeader(header, name);
    else if (opened) opened(response);
  }
  return emit.apply(this, arguments);
};
process.argv = [
  process.argv[0],
  createRequire(path.join(site, 'package.json')).resolve('next/dist/bin/next'),
  'start', site, '--hostname', '127.0.0.1', '--port', port,
];
require(process.argv[1]);
