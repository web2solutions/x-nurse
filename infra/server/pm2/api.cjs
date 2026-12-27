// 035/FR-016: one instance of the API under PM2. PM2 loads this file with `require`, which refuses
// a module that waits at its top level, as the start of the API does.
// The instance reads its own secrets, so PM2 never holds one. The values that PM2 gives win.
process.loadEnvFile('/etc/xnurse/api.env');
require('../../../tools/tooling/application-runtime.cjs');

import('../../../apps/api/src/serve.ts');
