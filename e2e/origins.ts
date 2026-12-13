// Where the end-to-end servers listen. E2E_PORT_OFFSET moves every port at once, so a run in one
// checkout does not reuse servers another checkout already started on the default ports.
// The empty-catalog suite (XNU-112) runs its own servers on its own database, 40 ports higher,
// so it never reaches a server that reads the shared database. The guide-seed suite (XNU-135)
// runs 80 ports higher for the same reason.
const suiteOffsets: Record<string, number> = { 'empty-catalog': 40, 'guide-seed': 80, development: 120 };
const suiteOffset = suiteOffsets[process.env.E2E_SUITE ?? ''] ?? 0;
const offset = Number(process.env.E2E_PORT_OFFSET ?? '0') + suiteOffset;

export const ports = {
  api: 8788 + offset,
  web: 5176 + offset,
  backoffice: 5177 + offset,
  site: 3100 + offset,
  // The e2e PTAX stub the hourly rate job reads (002/FR-012); never a real network call.
  ptaxStub: 3210 + offset,
};

const local = (port: number) => `http://127.0.0.1:${port}`;

export const origins = {
  api: local(ports.api),
  web: local(ports.web),
  backoffice: local(ports.backoffice),
  site: local(ports.site),
};
