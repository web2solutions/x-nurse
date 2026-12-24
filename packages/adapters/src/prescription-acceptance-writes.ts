import { randomUUID } from 'node:crypto';
import type {
  AcceptedDose, OpenProtocol, PrescriptionAcceptanceUnit, PrescriptionPart, StoredSuggestion,
} from '@x-nurse/application';

export type Row = Record<string, unknown>;

/** Runs one statement in the acceptance transaction; `:memberId` is always bound. */
export type RunSql = (sql: string, replacements?: Record<string, unknown>) => Promise<Row[]>;

/** The acceptance writes inside the transaction that holds the suggestion row (025/FR-024). */
export default class PrescriptionAcceptanceWrites implements PrescriptionAcceptanceUnit {
  readonly suggestion: StoredSuggestion;

  readonly #run: RunSql;

  constructor(suggestion: StoredSuggestion, run: RunSql) {
    this.suggestion = suggestion;
    this.#run = run;
  }

  async applyNutrition(
    diet: { dietSlug: string | null; targetCalories: number | null },
  ): Promise<void> {
    if (diet.dietSlug !== null) {
      await this.#run(
        `INSERT INTO member_diet_choices (
           account_id, diet_slug, fasting_window, suggestion_dismissed
         ) VALUES (:memberId, :dietSlug, NULL, false)
         ON CONFLICT (account_id) DO UPDATE SET diet_slug = EXCLUDED.diet_slug`,
        diet,
      );
    }
    await this.#run(
      `INSERT INTO prescription_acceptances (account_id, diet_slug, target_calories, accepted_at)
       VALUES (:memberId, :dietSlug, :targetCalories, now())
       ON CONFLICT (account_id) DO UPDATE SET
         diet_slug = EXCLUDED.diet_slug,
         target_calories = EXCLUDED.target_calories,
         accepted_at = now()`,
      diet,
    );
  }

  async applyTraining(loadKg: number): Promise<boolean> {
    const updated = await this.#run(
      `UPDATE routine_exercises e
          SET target_load_kg = :loadKg
         FROM routine_days d
         JOIN routines r ON r.id = d.routine_id
        WHERE e.day_id = d.id AND r.account_id = :memberId
        RETURNING e.id`,
      { loadKg },
    );
    if (updated.length === 0) return false;
    await this.#run(
      `INSERT INTO prescription_acceptances (account_id, training_load_kg, accepted_at)
       VALUES (:memberId, :loadKg, now())
       ON CONFLICT (account_id) DO UPDATE SET
         training_load_kg = EXCLUDED.training_load_kg,
         accepted_at = now()`,
      { loadKg },
    );
    return true;
  }

  /**
   * The member's open protocols. The advisory lock holds until the transaction ends, so another
   * suggestion of the same member sees the draft this one creates: with no protocol yet, there
   * is no row to lock (025/AC-024.3).
   */
  async openProtocols(): Promise<OpenProtocol[]> {
    await this.#run("SELECT pg_advisory_xact_lock(hashtext('prescription-dose:' || :memberId))");
    const rows = await this.#run(
      `SELECT p.id, p.name, pr.name AS product_name
         FROM protocols p
         JOIN members m ON m.id = p.member_id
         LEFT JOIN products pr ON pr.id = p.product_id
        WHERE m.account_id = :memberId AND p.state <> 'completed'
        ORDER BY p.created_at, p.id
          FOR UPDATE OF p`,
    );
    return rows.map((row) => ({
      id: String(row.id),
      name: (row.name as string | null) ?? null,
      productName: (row.product_name as string | null) ?? null,
    }));
  }

  async updateProtocol(protocolId: string, dose: AcceptedDose): Promise<void> {
    await this.#run(
      `UPDATE protocols
          SET dose_mg = :doseMg,
              frequency = COALESCE(CAST(:frequency AS text), frequency),
              weekday = COALESCE(CAST(:weekday AS integer), weekday)
        WHERE id = :protocolId`,
      { protocolId, doseMg: dose.doseMg, ...PrescriptionAcceptanceWrites.#rate(dose) },
    );
  }

  async createDraft(substance: string, dose: AcceptedDose): Promise<void> {
    const rate = PrescriptionAcceptanceWrites.#rate(dose);
    await this.#run(
      `INSERT INTO protocols (
         id, group_id, kind, member_id, name, dose_mg, frequency, weekday, state
       )
       SELECT :id, a.group_id, 'ad-hoc', m.id, :substance, :doseMg, :frequency,
              CAST(:weekday AS integer), 'draft'
         FROM accounts a JOIN members m ON m.account_id = a.id
        WHERE a.id = :memberId`,
      {
        id: randomUUID(),
        substance,
        doseMg: dose.doseMg,
        frequency: rate.frequency ?? 'daily',
        weekday: rate.weekday,
      },
    );
  }

  async record(parts: PrescriptionPart[], state: 'open' | 'accepted'): Promise<void> {
    await this.#run(
      `UPDATE prescription_suggestions
          SET accepted_parts = CAST(:parts AS text[]),
              state = :state,
              decided_at = CASE WHEN :state = 'accepted' THEN now() ELSE decided_at END
        WHERE id = :id`,
      { id: this.suggestion.id, parts: `{${parts.join(',')}}`, state },
    );
  }

  /** Daily and weekly change the rate; any other phrase changes only the dose. */
  static #rate(dose: AcceptedDose): { frequency: string | null; weekday: number | null } {
    if (dose.frequencyText === 'weekly') return { frequency: 'weekly', weekday: dose.weekday };
    return { frequency: dose.frequencyText === 'daily' ? 'daily' : null, weekday: null };
  }
}
