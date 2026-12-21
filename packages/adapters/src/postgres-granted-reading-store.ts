import type {
  DayCheckIn, GrantedPerson, GrantedRange, GrantedReadingStore, GrantedSectionView, GrantSection,
  NutritionAssessment,
} from '@x-nurse/application';
import { LocalDayMath, mealSlots, type MeasurementPatch } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import type HealthFieldVault from './health-field-vault';

type Run = <Row>(sql: string) => Promise<Row[]>;

type PersonRow = {
  id: string; account_id: string; member_name: string; sections: string; expires_at: Date;
};
type EntryRow = {
  day: string; food_name: string | null; grams: string; meal_slot: string | null;
  eaten_at: string | null; nutrients: Record<string, number | null> | string;
};
type TargetRow = {
  day: string; calories: string; protein_grams: string; carbohydrate_grams: string;
  fat_grams: string;
};
type PlanRow = {
  day: string; meal_slot: string; food_name: string; grams: string;
  outcome: 'eaten' | 'replaced' | null;
};

const day = (column: string) => `to_char(${column}, 'YYYY-MM-DD') AS day`;

const daysOf = ({ from, to }: GrantedRange): string[] => (
  Array.from({ length: LocalDayMath.between(from, to) + 1 }, (_unused, index) => (
    LocalDayMath.shift(from, index)
  ))
);

const measurementColumns: Record<keyof MeasurementPatch, string> = {
  waistCm: 'waist_cm',
  neckCm: 'neck_cm',
  hipCm: 'hip_cm',
  chestMm: 'chest_mm',
  midaxillaryMm: 'midaxillary_mm',
  tricepsMm: 'triceps_mm',
  subscapularMm: 'subscapular_mm',
  abdomenMm: 'abdomen_mm',
  suprailiacMm: 'suprailiac_mm',
  thighMm: 'thigh_mm',
};

const numberOf = (value: unknown): number | null => (
  value === null || value === undefined ? null : Number(value)
);

/**
 * Every read by a professional (021/FR-024, FR-026). It runs as app_professional, which has no
 * right to write and sees a row only while a grant in force opens its section.
 */
export default class PostgresGrantedReadingStore implements GrantedReadingStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  async accept(
    professionalId: string,
    tokenHash: string,
  ): Promise<'accepted' | 'invalid' | 'not_approved'> {
    const [row] = await this.#as(professionalId, { tokenHash }, (run) => (
      run<{ result: 'accepted' | 'invalid' | 'not_approved' }>(
        'SELECT accept_nutrition_grant(:tokenHash) AS result',
      )
    ));
    return row!.result;
  }

  async people(professionalId: string): Promise<GrantedPerson[]> {
    const rows = await this.#as(professionalId, {}, (run) => run<PersonRow>(
      `SELECT id, account_id, member_name, array_to_string(sections, ',') AS sections, expires_at
         FROM nutrition_grants ORDER BY member_name, id`,
    ));
    return rows.map((row) => ({
      id: row.id,
      memberId: row.account_id,
      name: row.member_name,
      sections: row.sections.split(',') as GrantSection[],
      expiresAt: new Date(row.expires_at),
    }));
  }

  async read(
    professionalId: string,
    person: GrantedPerson,
    section: GrantSection,
    range: GrantedRange,
  ): Promise<GrantedSectionView | null> {
    const values = {
      grantId: person.id, memberId: person.memberId, section, ...range,
    };
    return this.#as(professionalId, values, async (run) => {
      const [open] = await run<{ allowed: boolean }>(
        'SELECT professional_may_read(:grantId, :memberId, :section) AS allowed',
      );
      if (open?.allowed !== true) {
        return null;
      }
      await run(
        `INSERT INTO nutrition_grant_reads (grant_id, account_id, section)
         VALUES (:grantId, :memberId, :section)`,
      );
      switch (section) {
        case 'diary': return PostgresGrantedReadingStore.#diary(run, range);
        case 'body': return PostgresGrantedReadingStore.#body(run);
        case 'plan': return PostgresGrantedReadingStore.#plan(run, range);
        case 'record': return this.#record(run);
        default: return this.#assessment(run);
      }
    });
  }

  static async #diary(run: Run, range: GrantedRange): Promise<GrantedSectionView> {
    const entries = await run<EntryRow>(
      `SELECT ${day('local_day')}, food_name, grams, nutrients, meal_slot,
              to_char(eaten_at, 'HH24:MI') AS eaten_at
         FROM diary_entries WHERE account_id = :memberId AND local_day BETWEEN :from AND :to
        ORDER BY local_day, eaten_at NULLS LAST, created_at, id`,
    );
    const targets = await run<TargetRow>(
      `SELECT ${day('effective_day')}, calories, protein_grams, carbohydrate_grams, fat_grams
         FROM recorded_targets WHERE account_id = :memberId AND effective_day <= :to
        ORDER BY effective_day DESC`,
    );
    return {
      section: 'diary',
      days: daysOf(range).map((localDay) => {
        // The target of a day is the last one recorded up to it (014/FR-006).
        const target = targets.find((row) => row.day <= localDay);
        return {
          localDay,
          target: target === undefined ? null : {
            calories: Number(target.calories),
            protein: Number(target.protein_grams),
            carbohydrate: Number(target.carbohydrate_grams),
            fat: Number(target.fat_grams),
          },
          entries: entries.filter((row) => row.day === localDay).map((row) => {
            const nutrients = typeof row.nutrients === 'string'
              ? JSON.parse(row.nutrients) as Record<string, number | null> : row.nutrients;
            return {
              foodName: row.food_name,
              grams: Number(row.grams),
              mealSlot: row.meal_slot,
              eatenAt: row.eaten_at,
              nutrients: {
                calories: numberOf(nutrients.calories),
                protein: numberOf(nutrients.protein),
                carbohydrate: numberOf(nutrients.carbohydrate),
                fat: numberOf(nutrients.fat),
              },
            };
          }),
        };
      }),
    };
  }

  static async #body(run: Run): Promise<GrantedSectionView> {
    const weights = await run<{ day: string; weight_kg: string }>(
      `SELECT ${day('local_day')}, weight_kg FROM weight_records
        WHERE account_id = :memberId AND local_day BETWEEN :from AND :to ORDER BY local_day DESC`,
    );
    const measurements = await run<Record<string, string | null>>(
      `SELECT ${day('local_day')}, ${Object.values(measurementColumns).join(', ')},
              manual_body_fat_percent
         FROM measurements
        WHERE account_id = :memberId AND local_day BETWEEN :from AND :to ORDER BY local_day DESC`,
    );
    return {
      section: 'body',
      weights: weights.map((row) => ({ localDay: row.day, weightKg: Number(row.weight_kg) })),
      measurements: measurements.map((row) => ({
        localDay: row.day!,
        values: Object.fromEntries(Object.entries(measurementColumns).map(([field, column]) => (
          [field, numberOf(row[column])]
        ))) as MeasurementPatch,
        manualBodyFatPercent: numberOf(row.manual_body_fat_percent),
      })),
    };
  }

  static async #plan(run: Run, range: GrantedRange): Promise<GrantedSectionView> {
    const rows = await run<PlanRow>(
      `SELECT to_char(i.local_day, 'YYYY-MM-DD') AS day, i.meal_slot, i.food_name, i.grams, o.outcome
         FROM plan_items i LEFT JOIN plan_outcomes o
           ON o.account_id = i.account_id AND o.local_day = i.local_day AND o.meal_slot = i.meal_slot
        WHERE i.account_id = :memberId AND i.local_day BETWEEN :from AND :to
        ORDER BY i.local_day, i.position, i.id`,
    );
    return {
      section: 'plan',
      days: daysOf(range).map((localDay) => ({
        localDay,
        meals: mealSlots.flatMap((mealSlot) => {
          const items = rows.filter((row) => row.day === localDay && row.meal_slot === mealSlot);
          return items.length === 0 ? [] : [{
            mealSlot,
            outcome: items[0]!.outcome,
            items: items.map((row) => ({ foodName: row.food_name, grams: Number(row.grams) })),
          }];
        }),
      })),
    };
  }

  async #record(run: Run): Promise<GrantedSectionView> {
    const rows = await run<{ day: string; answers_sealed: string }>(
      `SELECT ${day('local_day')}, answers_sealed FROM day_check_ins
        WHERE account_id = :memberId AND local_day BETWEEN :from AND :to ORDER BY local_day DESC`,
    );
    return {
      section: 'record',
      checkIns: rows.map((row) => ({
        localDay: row.day,
        ...JSON.parse(this.#vault.open(row.answers_sealed)) as Omit<DayCheckIn, 'localDay'>,
      })),
    };
  }

  async #assessment(run: Run): Promise<GrantedSectionView> {
    const [row] = await run<{ day: string; answers_sealed: string }>(
      `SELECT ${day('updated_on')}, answers_sealed FROM nutrition_assessments
        WHERE account_id = :memberId`,
    );
    return {
      section: 'assessment',
      assessment: row === undefined ? null : {
        ...JSON.parse(this.#vault.open(row.answers_sealed)) as NutritionAssessment,
        updatedOn: row.day,
      },
    };
  }

  /** One transaction as app_professional, for one professional. */
  #as<T>(
    professionalId: string,
    values: Record<string, unknown>,
    work: (run: Run) => Promise<T>,
  ): Promise<T> {
    return this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query(
        "SELECT set_config('app.professional_id', :professionalId, true)",
        { replacements: { professionalId }, transaction },
      );
      await this.#sequelize.query('SET LOCAL ROLE app_professional', { transaction });
      return work(async <Row>(sql: string) => {
        const [rows] = await this.#sequelize.query(sql, { replacements: values, transaction });
        return rows as Row[];
      });
    });
  }
}
