import { LocalCalendar } from '@x-nurse/domain';
import type { CustomerContext } from './inventory-ports';
import type { Clock } from './ports';
import type { Profile, ProfileStore } from './profile-ports';

export type ProfileResult =
  | { status: 'ok'; value: Profile }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const day = /^\d{4}-\d{2}-\d{2}$/u;

/** A real calendar day, written YYYY-MM-DD. */
const isDay = (value: string) => day.test(value)
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

const within = (value: number | null, max: number) => value === null
  || (Number.isFinite(value) && value > 0 && value <= max);

/**
 * Reads and saves the signed-in member's own profile (XNU-98, 001/FR-002, AC-002.1, NFR-005,
 * decision 0012). A refused save stores nothing and names every field it refused.
 */
export default class ProfileBook {
  readonly #store: ProfileStore;

  readonly #clock: Clock;

  constructor(store: ProfileStore, clock: Clock) {
    this.#store = store;
    this.#clock = clock;
  }

  async read(customer: CustomerContext): Promise<ProfileResult> {
    const profile = await this.#store.profile(customer.accountId, customer.memberId);
    return profile ? { status: 'ok', value: profile } : { status: 'not_found' };
  }

  async save(customer: CustomerContext, input: Profile): Promise<ProfileResult> {
    const blank = (value: string | null) => (value === null || value.trim() === '' ? null : value.trim());
    const profile: Profile = {
      ...input,
      name: input.name.trim(),
      contactEmail: blank(input.contactEmail),
      mobilePhone: blank(input.mobilePhone),
      goals: input.goals.trim(),
      healthNotes: input.healthNotes.trim(),
    };
    const today = new LocalCalendar(customer.timeZone).dayOf(this.#clock.now());
    const born = profile.dateOfBirth;
    const fields = [
      ...(profile.name.length >= 1 && profile.name.length <= 80 ? [] : ['name']),
      ...(profile.contactEmail === null
        || (profile.contactEmail.length <= 254 && email.test(profile.contactEmail)) ? [] : ['contactEmail']),
      ...(profile.mobilePhone === null || profile.mobilePhone.length <= 30 ? [] : ['mobilePhone']),
      ...(within(profile.weightKg, 700) ? [] : ['weightKg']),
      ...(within(profile.heightCm, 300) ? [] : ['heightCm']),
      ...(born === null || (isDay(born) && born >= '1900-01-01' && born <= today) ? [] : ['dateOfBirth']),
      ...(profile.goals.length <= 500 ? [] : ['goals']),
      ...(profile.healthNotes.length <= 1000 ? [] : ['healthNotes']),
    ];
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    const at = this.#clock.now();
    const saved = await this.#store.save(customer.accountId, customer.memberId, profile, at);
    return saved ? { status: 'ok', value: profile } : { status: 'not_found' };
  }
}
