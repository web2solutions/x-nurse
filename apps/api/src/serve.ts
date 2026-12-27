import Application from './application';

const application = new Application(process.env);

const stop = () => {
  application.stop().then(
    () => process.exit(0),
    (error: unknown) => {
      process.stderr.write(`x-nurse API did not close cleanly: ${String(error)}\n`);
      process.exit(1);
    },
  );
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const address = await application.start();
if (address !== null) {
  process.stdout.write(`x-nurse API listening on http://${address.host}:${address.port}\n`);
  // PM2 waits for this word before it ends the instance that this one replaces (035/FR-016).
  process.send?.('ready');
}
