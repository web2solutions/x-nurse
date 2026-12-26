import {
  afterEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import Application from './application';

const env = {
  DATABASE_URL: 'postgres://unused',
  API_PORT: '0',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

/** Records the order of events; `unsafe` is what the role check reads. */
class RecordingDatabase {
  readonly events: string[] = [];

  readonly #unsafe: boolean;

  readonly #check: Promise<void>;

  constructor(unsafe = false, check: Promise<void> = Promise.resolve()) {
    this.#unsafe = unsafe;
    this.#check = check;
  }

  open(): Sequelize {
    return {
      query: async () => {
        this.events.push('query');
        await this.#check;
        return [[{ unsafe: this.#unsafe }]];
      },
      close: async () => { this.events.push('close'); },
    } as unknown as Sequelize;
  }
}

const running: Application[] = [];

function application(
  database: RecordingDatabase,
  prepare?: () => Promise<void>,
): Application {
  const made = new Application(env, {
    open: () => database.open(),
    ...(prepare ? { prepare } : {}),
  });
  running.push(made);
  return made;
}

/** An application whose preparation begins and then waits for the test. */
function held(database: RecordingDatabase) {
  const began = Promise.withResolvers<void>();
  const end = Promise.withResolvers<void>();
  const app = application(database, async () => {
    began.resolve();
    await end.promise;
  });
  return { app, began: began.promise, end };
}

afterEach(async () => {
  await Promise.allSettled(running.splice(0).map((made) => made.stop()));
});

describe('Application (035/FR-016, T-031)', () => {
  it('checks the role, prepares, and then answers the injected routes', async () => {
    const database = new RecordingDatabase();
    const app = application(database, async () => { database.events.push('prepare'); });
    const address = await app.start();
    expect(database.events).toEqual(['query', 'prepare']);
    const base = `http://${address!.host}:${address!.port}`;
    expect((await fetch(`${base}/v1/app/me`)).status).toBe(401);
    expect((await fetch(`${base}/v1/health`, { method: 'DELETE' })).status).toBe(405);
    expect((await fetch(`${base}/v1/unknown`)).status).toBe(404);
  });

  it('does not listen and closes the database when the role can bypass row-level security', async () => {
    const database = new RecordingDatabase(true);
    const app = application(database, async () => { database.events.push('prepare'); });
    await expect(app.start()).rejects.toThrow('refuses to start');
    expect(database.events).toEqual(['query', 'close']);
  });

  it('closes the database when the preparation fails', async () => {
    const database = new RecordingDatabase();
    const app = application(database, async () => { throw new Error('no seed'); });
    await expect(app.start()).rejects.toThrow('no seed');
    expect(database.events.at(-1)).toBe('close');
  });

  it('stops once: no new connection, then the database closes', async () => {
    const database = new RecordingDatabase();
    const app = application(database);
    const address = await app.start();
    await Promise.all([app.stop(), app.stop()]);
    expect(database.events.filter((event) => event === 'close')).toHaveLength(1);
    await expect(fetch(`http://${address!.host}:${address!.port}/v1/health`)).rejects.toThrow();
  });

  it('waits for the role check, and then neither prepares nor listens (XNU-436)', async () => {
    const check = Promise.withResolvers<void>();
    const database = new RecordingDatabase(false, check.promise);
    const app = application(database, async () => { database.events.push('prepare'); });
    const started = app.start();
    const stopped = app.stop().then(() => { database.events.push('stopped'); });
    await Bun.sleep(5);
    expect(database.events).toEqual(['query']);
    check.resolve();
    expect(await started).toBeNull();
    await stopped;
    expect(database.events).toEqual(['query', 'close', 'stopped']);
  });

  it('waits for a preparation that began, and never listens (XNU-436)', async () => {
    const database = new RecordingDatabase();
    const { app, began, end } = held(database);
    const started = app.start();
    await began;
    const stopped = app.stop().then(() => { database.events.push('stopped'); });
    await Bun.sleep(5);
    expect(database.events).toEqual(['query']);
    end.resolve();
    expect(await started).toBeNull();
    await stopped;
    expect(database.events).toEqual(['query', 'close', 'stopped']);
  });

  it('reports a preparation that fails during a stop, to both callers (XNU-436)', async () => {
    const database = new RecordingDatabase();
    const { app, began, end } = held(database);
    const started = app.start().catch((error: Error) => error.message);
    await began;
    const stopped = app.stop().catch((error: Error) => error.message);
    end.reject(new Error('no seed'));
    expect(await started).toBe('no seed');
    expect(await stopped).toBe('no seed');
    expect(database.events).toEqual(['query', 'close']);
  });

  it('does not touch the database when it is stopped before it starts', async () => {
    const database = new RecordingDatabase();
    const app = application(database);
    await app.stop();
    expect(await app.start()).toBeNull();
    expect(database.events).toEqual(['close']);
  });
});
