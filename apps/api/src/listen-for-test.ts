import type Application from './application';

/** Listens on a free loopback port. It skips the role check: the test database is its owner. */
export default async function listenForTest(application: Application): Promise<string> {
  const { host, port } = await application.server.start({ host: '127.0.0.1', port: 0 });
  return `http://${host}:${port}`;
}
