import Container from './container';

const container = new Container(process.env);
await container.verify();
const { host, port } = container.config;
const server = container.server().create();
server.listen(port, host, () => {
  process.stdout.write(`x-nurse API listening on http://${host}:${port}\n`);
});
const stop = () => {
  server.close(() => {
    container.close().finally(() => process.exit(0));
  });
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
