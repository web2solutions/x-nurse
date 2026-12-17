import { timingSafeEqual } from 'node:crypto';
import { GroupFeed } from '@x-nurse/application';
import type {
  AlertPreferences, DeviceAlertPart, DeviceView, FeedFact,
} from '@x-nurse/application';
import type { PostgresJobRuns } from '@x-nurse/adapters';
import {
  alertPreferenceSchema, feedQuerySchema, registerDeviceSchema,
} from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const fact = (entry: FeedFact) => ({ ...entry, at: entry.at.toISOString() });

const device = (entry: DeviceView) => ({
  ...entry,
  createdAt: entry.createdAt.toISOString(),
  lastSeenAt: entry.lastSeenAt.toISOString(),
  invalidAt: entry.invalidAt === null ? null : entry.invalidAt.toISOString(),
});

type JobPorts = {
  alerts: DeviceAlertPart;
  jobRuns: PostgresJobRuns;
  jobSecret: string;
  clock: { now(): Date };
  ids: { next(): string };
};

/**
 * Group feed, alert preference, and device routes (001/FR-025, FR-047; 002/FR-011; XNU-62).
 * Customer routes run through the gate as `member` — every account of the group reads the
 * feed and manages its own alerts; the job route authenticates the shared job secret only.
 */
export default class AlertsController {
  readonly #feed: GroupFeed;

  readonly #preferences: AlertPreferences;

  readonly #gate: CustomerGate;

  readonly #clock: { now(): Date };

  readonly #pushKey: string | null;

  readonly #job: JobPorts;

  constructor(
    feed: GroupFeed,
    preferences: AlertPreferences,
    gate: CustomerGate,
    job: JobPorts,
    pushKey: string | null,
  ) {
    this.#feed = feed;
    this.#preferences = preferences;
    this.#gate = gate;
    this.#job = job;
    this.#clock = job.clock;
    this.#pushKey = pushKey;
  }

  /** GET /v1/feed?day=YYYY-MM-DD — the day's facts, today in the group's zone by default. */
  feed(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const asked = request.query.get('day');
      const parsed = feedQuerySchema.safeParse({
        day: asked ?? GroupFeed.today(customer.timeZone, this.#clock.now()),
      });
      if (!parsed.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(parsed.error.issues));
      }
      const facts = await this.#feed.day(customer, parsed.data.day);
      return { status: 200, body: { facts: facts.map(fact) } };
    }, 'member');
  }

  /** GET /v1/alerts/preference — the saved preference, or the default (alerts off). */
  preference(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200, body: await this.#preferences.read(customer),
    }), 'member');
  }

  /** PUT /v1/alerts/preference — validated by the domain rule (AC-047.1). */
  async savePreference(request: ApiRequest): Promise<ApiResponse> {
    const input = alertPreferenceSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
    }
    return this.#gate.run(request, async (customer) => {
      const saved = await this.#preferences.write(customer, input.data);
      if (saved.status === 'refused') {
        return fail(400, 'validation_failed', saved.fields);
      }
      return { status: 200, body: saved.preference };
    }, 'member');
  }

  /** GET /v1/alerts/push-key — the VAPID public key; null when push is off. No health data. */
  pushKey(): ApiResponse {
    return { status: 200, body: { publicKey: this.#pushKey } };
  }

  /** GET /v1/devices — the account's registrations (002/FR-011). */
  devices(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: { devices: (await this.#preferences.devices(customer)).map(device) },
    }), 'member');
  }

  /** POST /v1/devices — a push subscription registers; the same endpoint refreshes. */
  registerDevice(request: ApiRequest): Promise<ApiResponse> {
    const input = registerDeviceSchema.safeParse(request.body);
    if (!input.success) {
      return Promise.resolve(fail(400, 'validation_failed', CustomerGate.fields(input.error.issues)));
    }
    return this.#gate.run(request, async (customer) => {
      await this.#preferences.register(customer, { ...input.data, at: this.#clock.now() });
      return {
        status: 201,
        body: { devices: (await this.#preferences.devices(customer)).map(device) },
      };
    }, 'member');
  }

  /** DELETE /v1/devices/:id */
  removeDevice(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      await this.#preferences.remove(customer, request.params?.id ?? '');
      return {
        status: 200,
        body: { devices: (await this.#preferences.devices(customer)).map(device) },
      };
    }, 'member');
  }

  /** POST /v1/jobs/device-alerts — the tick pg_cron calls; the job secret authorizes it,
   * never a member or operator token (001/FR-047). */
  async runDeviceAlerts(request: ApiRequest): Promise<ApiResponse> {
    if (!AlertsController.#jobAuthorized(request, this.#job.jobSecret)) {
      return fail(401, 'session_ended');
    }
    const startedAt = this.#clock.now();
    const result = await this.#job.alerts.run();
    await this.#job.jobRuns.record({
      id: this.#job.ids.next(),
      job: 'device-alerts',
      startedAt,
      finishedAt: this.#clock.now(),
      affected: result.affected,
      failures: result.failures,
      status: result.failures > 0 ? 'partial' : 'succeeded',
    });
    return { status: 200, body: result };
  }

  /** The job routes authenticate the shared job secret only, never a user token. */
  static #jobAuthorized(request: ApiRequest, jobSecret: string): boolean {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const expected = Buffer.from(jobSecret);
    const actual = Buffer.from(token);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}
