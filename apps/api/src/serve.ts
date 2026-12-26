import Application from './application';
import SeedImport from './seed-import';
import SeedImportFailure from './seed-import-failure';

const seed = new SeedImport(process.env);
const application = new Application(process.env, { prepare: () => seed.run() });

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

try {
  const address = await application.start();
  if (address !== null) {
    process.stdout.write(`x-nurse API listening on http://${address.host}:${address.port}\n`);
  }
} catch (error) {
  if (!(error instanceof SeedImportFailure)) {
    throw error;
  }
  process.stderr.write(error.message);
  process.exit(error.code);
}
