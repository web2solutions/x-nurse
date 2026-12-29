import Application from './application';

const application = new Application(process.env);
const { trace } = application;

/** A failure that no request waits for (038/FR-003). */
const report = (error: unknown, origin: 'start' | 'work') => {
  if (trace) {
    trace.fail(error, origin);
    // Nobody visits a process that starts, so its words quote no customer. The operator needs them.
    if (origin === 'start' && error instanceof Error) {
      trace.log(error.message);
    }
  } else {
    process.stderr.write(`x-nurse API ${origin} failed: ${String(error)}\n`);
  }
};
const say = (text: string) => (
  trace ? trace.log(text) : process.stdout.write(`${text}\n`));

process.on('unhandledRejection', (error) => report(error, 'work'));
process.on('uncaughtException', (error) => {
  // The state of the process is not known any more, so another one takes its place.
  report(error, 'work');
  trace?.flush();
  process.exit(1);
});

const stop = () => {
  application.stop().then(
    () => process.exit(0),
    (error: unknown) => {
      report(error, 'work');
      process.exit(1);
    },
  );
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

const begin = async () => {
  try {
    const address = await application.start();
    if (address !== null) {
      say(`x-nurse API listening on http://${address.host}:${address.port}`);
      // PM2 waits for this word before it ends the instance that this one replaces (035/FR-016).
      process.send?.('ready');
    }
  } catch (error) {
    report(error, 'start');
    process.exit(1);
  }
};
await (trace ? trace.start(begin) : begin());
