import type { Sequelize } from 'sequelize';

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

/** A point on the skin of a drawn body, measured in front of an organ of the atlas. */
export type BodyPoint = {
  x: number; y: number; z: number;
  /** The concepts of the Foundational Model of Anatomy it was measured on. */
  concepts: string[];
};

/** A place of the body, with its point in each sex that has the organ. */
export type BodyPlace = {
  slug: string;
  name: string;
  /** The system that shows the organ; null for a place of the skin itself. */
  system: 'muscular' | 'skeletal' | 'cardiovascular' | 'respiratory' | 'digestive' | 'urinary'
  | 'nervous' | 'endocrine' | 'reproductive' | null;
  men: BodyPoint | null;
  women: BodyPoint | null;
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
  /** How it shows on the hair or on the skin; null for an effect inside the body. */
  look: 'hairline' | 'crown' | 'hair' | 'spots' | null;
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

const pointOf = (sex: 'men' | 'women'): string => `SELECT place_slug, jsonb_build_object(
                    'x', x::float8, 'y', y::float8, 'z', z::float8, 'concepts', concepts) AS point
               FROM body_place_points WHERE sex = '${sex}'`;

/** The collaterals and what public sources say about them (023/FR-017, decision 0050). */
export default class PostgresCollateralStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** What the public may read: a source about a product that is not published stays out. */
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
           FROM collateral_evidence e
          WHERE EXISTS (SELECT 1 FROM products p WHERE p.slug = e.product_slug)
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
                look, source_title AS "sourceTitle", source_url AS "sourceUrl"
           FROM collateral_effects ORDER BY position`,
        { transaction },
      );
      const [places] = await this.#sequelize.query(
        `SELECT p.slug, p.name, p.system, m.point AS men, w.point AS women
           FROM body_places p
           LEFT JOIN (${pointOf('men')}) m ON m.place_slug = p.slug
           LEFT JOIN (${pointOf('women')}) w ON w.place_slug = p.slug
          ORDER BY p.slug`,
        { transaction },
      );
      const [classes] = await this.#sequelize.query(
        'SELECT name, label, plant FROM product_classes ORDER BY name',
        { transaction },
      );
      return {
        places: places as BodyPlace[],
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
        `INSERT INTO body_places (slug, name, system)
         SELECT v.slug, v.name, v.system
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(slug text, name text, system text)`,
        { replacements: { rows: JSON.stringify(places) }, transaction },
      );
      const points = places.flatMap(({ slug, men, women }) => [
        ...men ? [{ slug, sex: 'men', ...men }] : [],
        ...women ? [{ slug, sex: 'women', ...women }] : [],
      ]);
      await this.#sequelize.query(
        `INSERT INTO body_place_points (place_slug, sex, x, y, z, concepts)
         SELECT v.slug, v.sex, v.x, v.y, v.z, ARRAY(SELECT jsonb_array_elements_text(v.concepts))
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             slug text, sex text, x numeric, y numeric, z numeric, concepts jsonb)`,
        { replacements: { rows: JSON.stringify(points) }, transaction },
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
           (collateral_slug, place_slug, sex, what, how, look, source_title, source_url, position)
         SELECT v."collateralSlug", v."placeSlug", v.sex, v.what, v.how, v.look, v."sourceTitle",
                v."sourceUrl", v.position
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             "collateralSlug" text, "placeSlug" text, sex text, what text, how text,
             look text, "sourceTitle" text, "sourceUrl" text, position integer)`,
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
