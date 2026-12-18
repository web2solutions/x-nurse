import type { CatalogEntry, ExerciseCatalogStore } from '@x-nurse/application';
import { muscles } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';

type CatalogRow = {
  slug: string;
  name: string;
  name_en: string;
  family: string;
  pattern: CatalogEntry['pattern'];
  primary_muscle: CatalogEntry['primaryMuscle'];
  secondary_muscles: string;
  equipment: string;
  level: CatalogEntry['level'];
  movement: string;
  load_place: CatalogEntry['load'];
  steps: string;
  tips: string;
  mistakes: string;
  alternatives: string;
};

/** Arrays travel as text joined by the unit separator, which no catalog text holds. */
const SEPARATOR = '\u001f';
const joined = (column: string) => `array_to_string(${column}, chr(31)) AS ${column}`;
const split = (value: string): string[] => (value === '' ? [] : value.split(SEPARATOR));

/**
 * The exercise catalog (016/FR-001): the library rows the catalog filled, read under the
 * member role, so a retired row stays hidden by row-level security.
 */
export default class PostgresExerciseCatalogStore implements ExerciseCatalogStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async catalog(): Promise<CatalogEntry[]> {
    const rows = await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_customer', { transaction });
      const [found] = await this.#sequelize.query(
        `SELECT slug, name, name_en, family, pattern, primary_muscle, equipment, level, movement,
           load_place, ${['secondary_muscles', 'steps', 'tips', 'mistakes', 'alternatives']
    .map(joined).join(', ')}
         FROM library_exercises
         WHERE slug IS NOT NULL AND primary_muscle IN (:muscles)
         ORDER BY name`,
        // A muscle an operator confirmed outside the catalog vocabulary keeps the row in the
        // 007 library but out of the trainer catalog, so one edit never breaks the whole list.
        { transaction, replacements: { muscles: [...muscles] } },
      );
      return found as CatalogRow[];
    });
    return rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      nameEn: row.name_en,
      family: row.family,
      pattern: row.pattern,
      primaryMuscle: row.primary_muscle,
      secondaryMuscles: split(row.secondary_muscles),
      equipment: row.equipment,
      level: row.level,
      movement: row.movement,
      load: row.load_place,
      steps: split(row.steps),
      tips: split(row.tips),
      mistakes: split(row.mistakes),
      alternatives: split(row.alternatives),
    }));
  }
}
