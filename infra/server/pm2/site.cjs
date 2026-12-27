// 035/FR-016: one instance of the public site under PM2.
const { createRequire } = require('node:module');
const path = require('node:path');

process.loadEnvFile('/etc/xnurse/site.env');
require('../../../tools/tooling/application-runtime.cjs');

const site = path.resolve(__dirname, '../../../apps/site');
const port = process.env.PORT;
process.env.NODE_ENV = 'production';
process.argv = [
  process.argv[0],
  createRequire(path.join(site, 'package.json')).resolve('next/dist/bin/next'),
  'start', site, '--hostname', '127.0.0.1', '--port', port,
];
require(process.argv[1]);

// Next has no word for PM2, so this one is sent when the site answers.
const wait = () => fetch(`http://127.0.0.1:${port}/robots.txt`).then(
  () => process.send?.('ready'),
  () => setTimeout(wait, 100),
);
wait();
