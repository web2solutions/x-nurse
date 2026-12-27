// 035/FR-016: one instance of the API under PM2. PM2 loads this file with `require`, which refuses
// a module that waits at its top level, as the start of the API does.
const { readFileSync } = require('node:fs');
const path = require('node:path');

// The instance reads its own secrets, so PM2 never holds one. The values that PM2 gives win.
process.loadEnvFile('/etc/xnurse/api.env');
require('../../../tools/tooling/application-runtime.cjs');

// The answers that a release keeps in the cache are its own (039/FR-006): another one never reads them.
try {
  const release = readFileSync(path.resolve(__dirname, '../../../RELEASE'), 'utf8').trim();
  // Nobody tells a version on trial of a change, so it leaves no answer to the one that follows it.
  process.env.RELEASE_ID = process.env.API_SHARED_PORT === 'off' ? `${release}-try` : release;
} catch {
  // A copy of the repository has no such file.
}

import('../../../apps/api/src/serve.ts');
