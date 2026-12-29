import { tmpdir } from 'node:os';
import { join } from 'node:path';
import PortOffset from '../tools/e2e/src/port-offset';

// Where the end-to-end servers listen. E2E_PORT_OFFSET moves every port at once, so a run in one
// checkout does not reuse servers another checkout already started on the default ports.
// The empty-catalog suite (XNU-112) runs its own servers on its own database, 40 ports higher,
// so it never reaches a server that reads the shared database. The guide-seed suite (XNU-135)
// runs 80 ports higher for the same reason. The site-cache suite (XNU-165) runs 160 ports
// higher: it keeps the site's tagged data cache on, so it cannot share servers with a suite
// that turns the cache off. The catalog-ac suite (XNU-72) runs 200 ports higher: it owns a
// database with an exact published count, which the shared e2e database never has.
const suiteOffsets: Record<string, number> = {
  'empty-catalog': 40, 'guide-seed': 80, development: 120, 'site-cache': 160, 'catalog-ac': 200,
};
const suiteOffset = suiteOffsets[process.env.E2E_SUITE ?? ''] ?? 0;
const rawOffset = process.env.E2E_PORT_OFFSET;
const offset = (process.env.CI ? Number(rawOffset ?? '0') : PortOffset.local(rawOffset)) + suiteOffset;

export const ports = {
  api: 8788 + offset,
  web: 5176 + offset,
  backoffice: 5177 + offset,
  site: 3100 + offset,
  model: 5175 + offset,
  // The e2e PTAX stub the hourly rate job reads (002/FR-012); never a real network call.
  ptaxStub: 3210 + offset,
  // The e2e push stub the device-alerts job posts to (001/FR-047); HTTPS, never a real service.
  pushStub: 3211 + offset,
  // The e2e label-reader stub the item-proposal route reads (001/FR-027); never a real model.
  labelReaderStub: 3212 + offset,
  // The e2e meal-reader stub the meal-photo route reads (021/FR-010); never a real model.
  mealReaderStub: 3213 + offset,
  // A second API over the same database, with no meal reader configured (021/AC-015.2)
  // and with account mail over SMTP, as in production (035/FR-009).
  apiWithoutMealReader: 3214 + offset,
  // 3216 is the frozen API of e2e/nutrition-privacy.spec.ts.
  // The SMTP queue of that second API (035/FR-009); a real connection, never a real relay.
  smtpSink: 3217 + offset,
  // Two more APIs that e2e/guide-seed/two-starts.spec.ts starts together (035/T-035).
  firstStart: 3218 + offset,
  secondStart: 3219 + offset,
  // The second instance of the site in the site-cache suite (035/AC-016.3).
  secondSite: 3220 + offset,
  // The e2e Google GIS and tokeninfo stub (001/AC-001.2); never a real Google call.
  googleStub: 3215 + offset,
};

const local = (port: number) => `http://127.0.0.1:${port}`;

export { ptPublicPath, ptSite } from './site-paths';

export const origins = {
  api: local(ports.api),
  apiWithoutMealReader: local(ports.apiWithoutMealReader),
  web: local(ports.web),
  backoffice: local(ports.backoffice),
  site: local(ports.site),
  secondSite: local(ports.secondSite),
  model: local(ports.model),
  /** What the API writes about its requests and its errors (038/FR-013). */
  traceFile: join(tmpdir(), `x-nurse-e2e-trace-${ports.api}.log`),
};
