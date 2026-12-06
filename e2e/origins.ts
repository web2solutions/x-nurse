// Where the end-to-end servers listen. E2E_PORT_OFFSET moves every port at once, so a run in one
// checkout does not reuse servers another checkout already started on the default ports.
const offset = Number(process.env.E2E_PORT_OFFSET ?? '0');

export const ports = {
  api: 8788 + offset,
  web: 5176 + offset,
  backoffice: 5177 + offset,
  site: 3100 + offset,
};

const local = (port: number) => `http://127.0.0.1:${port}`;

export const origins = {
  api: local(ports.api),
  web: local(ports.web),
  backoffice: local(ports.backoffice),
  site: local(ports.site),
};
