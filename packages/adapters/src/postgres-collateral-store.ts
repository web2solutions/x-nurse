import type { Sequelize } from 'sequelize';
import TextArray from './text-array';

type Sourced = { sourceTitle: string; sourceUrl: string };

export type Collateral = {
  slug: string;
  name: string;
  label: string;
  summary: string;
  /** What to do when no item of the catalog answers, with its source. */
  care: ({ text: string } & Sourced) | null;
  /** The place of the drawn body that stands for it; null for none. */
  place: string | null;
};

/** A point on the skin of the drawn body, measured in front of an organ of the atlas. */
export type BodyPlace = {
  slug: string;
  name: string;
  /** The system that shows the organ; null for a place of the skin itself. */
  system: 'muscular' | 'skeletal' | 'cardiovascular' | 'respiratory' | 'digestive' | 'urinary'
  | 'nervous' | 'endocrine' | 'reproductive' | null;
  x: number;
  y: number;
  z: number;
  /** The concepts of the Foundational Model of Anatomy it was measured on. */
  concepts: string[];
};

/** A published class of products, with its Portuguese name. */
export type ProductClass = { name: string; label: string; plant: boolean };

/** One collateral that leads to another one, as a public source says it. */
export type CollateralPath = Sourced & {
  causeSlug: string;
  effectSlug: string;
  statement: string;
};

/** Where a collateral acts on the body, in whom, and how. */
export type CollateralEffect = Sourced & {
  collateralSlug: string;
  placeSlug: string;
  sex: 'men' | 'women' | 'both';
  what: string;
  how: string;
};

/** What one public source says about one product and one collateral. */
export type CollateralEvidence = {
  productSlug: string;
  collateralSlug: string;
  /** `limit` when the source says what the product does not reach, or its risk there. */
  role: 'cause' | 'control' | 'limit';
  /** `class` when the source speaks about the class of the product. */
  scope: 'compound' | 'class';
  kind: 'label' | 'meta-analysis' | 'trial' | 'cohort' | 'review' | 'case-report' | 'record';
  statement: string;
  sourceTitle: string;
  sourceUrl: string;
};

export type CollateralKnowledge = {
  collaterals: Collateral[];
  evidence: CollateralEvidence[];
  paths: CollateralPath[];
  effects: CollateralEffect[];
  places: BodyPlace[];
  classes: ProductClass[];
};

/** The collaterals and what public sources say about them (023/FR-017, decision 0047). */
export default class PostgresCollateralStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  published(): Promise<CollateralKnowledge> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      const [collaterals] = await this.#sequelize.query(
        `SELECT slug, name, label, summary, place,
                CASE WHEN care IS NULL THEN NULL ELSE jsonb_build_object(
                  'text', care, 'sourceTitle', care_title, 'sourceUrl', care_url) END AS care
           FROM collaterals ORDER BY position, slug`,
        { transaction },
      );
      const [evidence] = await this.#sequelize.query(
        `SELECT product_slug AS "productSlug", collateral_slug AS "collateralSlug", role, scope,
                kind, statement, source_title AS "sourceTitle", source_url AS "sourceUrl"
           FROM collateral_evidence
          ORDER BY collateral_slug, product_slug, scope DESC, source_url`,
        { transaction },
      );
      const [paths] = await this.#sequelize.query(
        `SELECT cause_slug AS "causeSlug", effect_slug AS "effectSlug", statement,
                source_title AS "sourceTitle", source_url AS "sourceUrl"
           FROM collateral_paths ORDER BY position`,
        { transaction },
      );
      const [effects] = await this.#sequelize.query(
        `SELECT collateral_slug AS "collateralSlug", place_slug AS "placeSlug", sex, what, how,
                source_title AS "sourceTitle", source_url AS "sourceUrl"
           FROM collateral_effects ORDER BY position`,
        { transaction },
      );
      const [places] = await this.#sequelize.query(
        `SELECT slug, name, system, x::float8 AS x, y::float8 AS y,
                z::float8 AS z, concepts
           FROM body_places ORDER BY y DESC, slug`,
        { transaction },
      );
      const [classes] = await this.#sequelize.query(
        'SELECT name, label, plant FROM product_classes ORDER BY name',
        { transaction },
      );
      return {
        places: (places as BodyPlace[]).map((row) => ({
          ...row, concepts: TextArray.read(row.concepts),
        })),
        classes: classes as ProductClass[],
        collaterals: collaterals as Collateral[],
        evidence: evidence as CollateralEvidence[],
        paths: paths as CollateralPath[],
        effects: effects as CollateralEffect[],
      };
    });
  }

  /** Makes the stored rows equal to the committed ones, in one transaction. */
  async apply({
    collaterals, evidence, paths, effects, places, classes,
  }: CollateralKnowledge): Promise<void> {
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query('DELETE FROM collateral_evidence', { transaction });
      await this.#sequelize.query('DELETE FROM collaterals', { transaction });
      await this.#sequelize.query('DELETE FROM body_places', { transaction });
      await this.#sequelize.query('DELETE FROM product_classes', { transaction });
      await this.#sequelize.query(
        `INSERT INTO body_places (slug, name, system, x, y, z, concepts)
         SELECT v.slug, v.name, v.system, v.x, v.y, v.z,
                ARRAY(SELECT jsonb_array_elements_text(v.concepts))
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             slug text, name text, system text, x numeric, y numeric, z numeric,
             concepts jsonb)`,
        { replacements: { rows: JSON.stringify(places) }, transaction },
      );
      await this.#sequelize.query(
        `INSERT INTO product_classes (name, label, plant)
         SELECT v.name, v.label, v.plant
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             name text, label text, plant boolean)`,
        { replacements: { rows: JSON.stringify(classes) }, transaction },
      );
      await this.#sequelize.query(
        `INSERT INTO collaterals
           (slug, name, label, summary, place, care, care_title, care_url, position)
         SELECT v.slug, v.name, v.label, v.summary, v.place, v.care->>'text', v.care->>'sourceTitle',
                v.care->>'sourceUrl', v.position
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             slug text, name text, label text, summary text, place text, care jsonb, position integer)`,
        {
          replacements: {
            rows: JSON.stringify(collaterals.map((row, position) => ({ ...row, position }))),
          },
          transaction,
        },
      );
      await this.#sequelize.query(
        `INSERT INTO collateral_evidence
           (product_slug, collateral_slug, role, scope, kind, statement, source_title, source_url)
         SELECT v."productSlug", v."collateralSlug", v.role, v.scope, v.kind, v.statement,
                v."sourceTitle", v."sourceUrl"
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             "productSlug" text, "collateralSlug" text, role text, scope text, kind text,
             statement text, "sourceTitle" text, "sourceUrl" text)`,
        { replacements: { rows: JSON.stringify(evidence) }, transaction },
      );
      await this.#sequelize.query(
        `INSERT INTO collateral_paths
           (cause_slug, effect_slug, statement, source_title, source_url, position)
         SELECT v."causeSlug", v."effectSlug", v.statement, v."sourceTitle", v."sourceUrl",
                v.position
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             "causeSlug" text, "effectSlug" text, statement text, "sourceTitle" text,
             "sourceUrl" text, position integer)`,
        {
          replacements: {
            rows: JSON.stringify(paths.map((row, position) => ({ ...row, position }))),
          },
          transaction,
        },
      );
      await this.#sequelize.query(
        `INSERT INTO collateral_effects
           (collateral_slug, place_slug, sex, what, how, source_title, source_url, position)
         SELECT v."collateralSlug", v."placeSlug", v.sex, v.what, v.how, v."sourceTitle",
                v."sourceUrl", v.position
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             "collateralSlug" text, "placeSlug" text, sex text, what text, how text,
             "sourceTitle" text, "sourceUrl" text, position integer)`,
        {
          replacements: {
            rows: JSON.stringify(effects.map((row, position) => ({ ...row, position }))),
          },
          transaction,
        },
      );
    });
  }
}
