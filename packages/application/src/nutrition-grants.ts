import { DiaryEntry, LocalDayMath, type MeasurementPatch, type NutrientValues } from '@x-nurse/domain';
import type { DayCheckIn } from './day-check-in';
import type { StoredAssessment } from './nutrition-assessment';
import type { IdSource, TokenCodec } from './ports';
import type { ProfessionalRegistration } from './professional-accounts';

/** The parts of the nutrition a member may open to a professional (021/FR-022). */
export type GrantSection = 'diary' | 'body' | 'plan' | 'record' | 'assessment';

export type GrantPeriod = 30 | 90 | 180;

export type GrantState = 'invited' | 'accepted' | 'active' | 'expired' | 'ended';

/** An invitation and the access it turned into, as the member sees it. */
export type NutritionGrant = {
  readonly id: string;
  readonly state: GrantState;
  readonly sections: readonly GrantSection[];
  readonly periodDays: GrantPeriod;
  readonly createdAt: Date;
  readonly inviteExpiresAt: Date;
  readonly professional: ProfessionalRegistration | null;
  readonly confirmedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly endedAt: Date | null;
};

/** One read by a professional (021/FR-026). */
export type GrantRead = {
  readonly id: string;
  readonly professionalName: string;
  readonly section: GrantSection | 'suggestion';
  readonly readAt: Date;
};

export interface NutritionGrantStore {
  /** Creates the invitation and ends the ones still waiting to be opened. */
  invite(memberId: string, input: {
    id: string; sections: readonly GrantSection[]; periodDays: GrantPeriod; tokenHash: string;
  }): Promise<NutritionGrant>;
  list(memberId: string): Promise<NutritionGrant[]>;
  /** Starts the period and ends an older access of the same professional. */
  confirm(memberId: string, id: string): Promise<boolean>;
  renew(memberId: string, id: string, periodDays: GrantPeriod): Promise<boolean>;
  setSections(memberId: string, id: string, sections: readonly GrantSection[]): Promise<boolean>;
  end(memberId: string, id: string): Promise<boolean>;
  reads(memberId: string, limit: number | null): Promise<GrantRead[]>;
  purge(memberId: string): Promise<void>;
}

/** One person in the professional's own list (021/FR-028). */
export type GrantedPerson = {
  readonly id: string;
  readonly memberId: string;
  readonly name: string;
  readonly sections: readonly GrantSection[];
  readonly expiresAt: Date;
};

type Macros = Pick<NutrientValues, 'calories' | 'protein' | 'carbohydrate' | 'fat'>;

export type GrantedRange = { readonly from: string; readonly to: string };

export type GrantedSectionView =
  | {
    section: 'diary';
    days: {
      localDay: string;
      target: {
        calories: number; protein: number; carbohydrate: number; fat: number;
      } | null;
      entries: {
        foodName: string | null;
        grams: number;
        mealSlot: string | null;
        eatenAt: string | null;
        nutrients: Macros;
      }[];
    }[];
  }
  | {
    section: 'body';
    weights: { localDay: string; weightKg: number }[];
    measurements: {
      localDay: string; values: MeasurementPatch; manualBodyFatPercent: number | null;
    }[];
  }
  | {
    section: 'plan';
    days: {
      localDay: string;
      meals: {
        mealSlot: string;
        outcome: 'eaten' | 'replaced' | null;
        items: { foodName: string; grams: number }[];
      }[];
    }[];
  }
  | { section: 'record'; checkIns: DayCheckIn[] }
  | { section: 'assessment'; assessment: StoredAssessment | null };

/** A grant this professional accepted that still waits for the member (028/FR-008). */
export type WaitingAccess = {
  readonly id: string;
  readonly name: string;
};

export interface GrantedReadingStore {
  accept(professionalId: string, tokenHash: string): Promise<'accepted' | 'invalid' | 'not_approved'>;
  people(professionalId: string): Promise<GrantedPerson[]>;
  waiting(professionalId: string): Promise<WaitingAccess[]>;
  /**
   * Records the read and reads the section in one transaction, so a read that cannot be recorded
   * shows nothing (021/NFR-004). Null when no grant in force opens the section.
   */
  read(
    professionalId: string,
    person: GrantedPerson,
    section: GrantSection,
    range: GrantedRange,
  ): Promise<GrantedSectionView | null>;
  /** Inserts diary entries under a grant; false when the grant does not allow writes (033/FR-009). */
  appendDiary(
    professionalId: string,
    person: GrantedPerson,
    entries: readonly DiaryEntry[],
  ): Promise<boolean>;
  saveCheckIn(
    professionalId: string,
    person: GrantedPerson,
    checkIn: DayCheckIn,
    sealed: string,
  ): Promise<boolean>;
  saveAssessment(
    professionalId: string,
    person: GrantedPerson,
    assessment: StoredAssessment,
    updatedOn: string,
    sealed: string,
  ): Promise<boolean>;
  savePlan(
    professionalId: string,
    person: GrantedPerson,
    localDay: string,
    mealSlot: import('@x-nurse/domain').MealSlot,
    items: readonly {
      readonly id: string;
      readonly foodId: string | null;
      readonly ownFoodId: string | null;
      readonly foodName: string;
      readonly grams: number;
    }[],
  ): Promise<boolean>;
  saveBody(
    professionalId: string,
    person: GrantedPerson,
    localDay: string,
    weightKg: number | null,
    measurement: {
      readonly values: MeasurementPatch;
      readonly manualBodyFatPercent: number | null;
    } | null,
  ): Promise<boolean>;
}

const readsShown = 200;
const bodyDays = 180;

/** What the member does with the access to their own nutrition (021/FR-022 to FR-027). */
export default class NutritionGrants {
  readonly #store: NutritionGrantStore;

  readonly #tokens: TokenCodec;

  readonly #ids: IdSource;

  constructor(ports: { store: NutritionGrantStore; tokens: TokenCodec; ids: IdSource }) {
    this.#store = ports.store;
    this.#tokens = ports.tokens;
    this.#ids = ports.ids;
  }

  /** The token is answered once; only its hash is stored. */
  async invite(
    memberId: string,
    input: { sections: readonly GrantSection[]; periodDays: GrantPeriod },
  ): Promise<{ token: string; grant: NutritionGrant }> {
    const token = this.#tokens.newToken();
    const grant = await this.#store.invite(memberId, {
      ...input, id: this.#ids.next(), tokenHash: this.#tokens.hash(token),
    });
    return { token, grant };
  }

  /** The access in force or waiting for a step; what ended stays only in the history. */
  async current(memberId: string): Promise<NutritionGrant[]> {
    return (await this.#store.list(memberId)).filter(({ state }) => state !== 'ended');
  }

  /** Taking the last section away ends the access (021, section 10). */
  setSections(
    memberId: string,
    id: string,
    sections: readonly GrantSection[],
  ): Promise<boolean> {
    return sections.length === 0
      ? this.#store.end(memberId, id)
      : this.#store.setSections(memberId, id, sections);
  }

  history(memberId: string): Promise<GrantRead[]> {
    return this.#store.reads(memberId, readsShown);
  }

  /** The days a section shows: 180 for the body, one week for the rest. */
  static range(section: GrantSection, from: string | null, today: string): GrantedRange | null {
    if (section === 'body') {
      return { from: LocalDayMath.shift(today, 1 - bodyDays), to: today };
    }
    const start = from ?? (section === 'plan' ? today : LocalDayMath.shift(today, -6));
    return LocalDayMath.isDay(start) ? { from: start, to: LocalDayMath.shift(start, 6) } : null;
  }
}
