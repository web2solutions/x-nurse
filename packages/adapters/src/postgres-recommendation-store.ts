import { GuideRecommendation, type RecommendationCitation } from '@x-nurse/domain';
import type {
  AcceptedRecommendation,
  LinkableCitation,
  RecommendationOwner,
  RecommendationStore,
  StoredRecommendation,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type QueryRow = Record<string, unknown>;

/** Postgres rows for 005/FR-026 recommendations. */
export default class PostgresRecommendationStore implements RecommendationStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  ownerExists(owner: RecommendationOwner): Promise<boolean> {
    return this.#asOperator(async (transaction) => {
      const sql = owner.kind === 'product'
        ? 'SELECT id FROM products WHERE id = :id'
        : 'SELECT id FROM guide_articles WHERE id = :id';
      const rows = await this.#query(transaction, sql, { id: owner.id });
      return rows.length > 0;
    });
  }

  async save(
    owner: RecommendationOwner,
    id: string,
    draft: AcceptedRecommendation,
  ): Promise<void> {
    await this.#asOperator(async (transaction) => {
      await this.#lockOwner(transaction, owner);
      await this.#query(
        transaction,
        `INSERT INTO guide_recommendations (
           id, product_id, article_id, text_pt, text_en, population_pt, population_en,
           evidence_kind_pt, evidence_kind_en, citation_id
         ) VALUES (
           :id, :productId, :articleId, :textPt, :textEn, :populationPt, :populationEn,
           :evidenceKindPt, :evidenceKindEn, :citationId
         )`,
        {
          id,
          productId: owner.kind === 'product' ? owner.id : null,
          articleId: owner.kind === 'article' ? owner.id : null,
          textPt: draft.textPt,
          textEn: draft.textEn,
          populationPt: draft.populationPt,
          populationEn: draft.populationEn,
          evidenceKindPt: draft.evidenceKindPt,
          evidenceKindEn: draft.evidenceKindEn,
          citationId: draft.citationId,
        },
      );
    });
  }

  list(owner: RecommendationOwner): Promise<StoredRecommendation[]> {
    return this.#asOperator((transaction) => this.#rows(transaction, owner));
  }

  citations(owner: RecommendationOwner): Promise<LinkableCitation[]> {
    return this.#asOperator((transaction) => this.#citationRows(transaction, owner));
  }

  async remove(owner: RecommendationOwner, recommendationId: string): Promise<boolean> {
    const column = owner.kind === 'product' ? 'product_id' : 'article_id';
    const rows = await this.#asOperator(async (transaction) => {
      await this.#lockOwner(transaction, owner);
      return this.#query(
        transaction,
        `DELETE FROM guide_recommendations
          WHERE id = :recommendationId AND ${column} = :ownerId
          RETURNING id`,
        { recommendationId, ownerId: owner.id },
      );
    });
    return rows.length > 0;
  }

  async citation(id: string): Promise<LinkableCitation | null> {
    const rows = await this.#asOperator((transaction) => this.#query(
      transaction,
      `SELECT id, product_id, citation_class, title, journal, year, public_id
         FROM product_citations WHERE id = :id`,
      { id },
    ));
    const row = rows[0];
    return row ? PostgresRecommendationStore.#citation(row) : null;
  }

  missingLinks(owner: RecommendationOwner): Promise<string[]> {
    return this.list(owner).then((rows) => rows
      .filter((row) => !GuideRecommendation.publicationLinked(row.citation))
      .map(() => 'recommendation.publication'));
  }

  async markPublished(owner: RecommendationOwner, version: number): Promise<string[]> {
    return this.#asOperator(async (transaction) => {
      await this.#lockOwner(transaction, owner);
      const rows = await this.#rows(transaction, owner);
      const missing = rows
        .filter((row) => !GuideRecommendation.publicationLinked(row.citation))
        .map(() => 'recommendation.publication');
      if (missing.length > 0) {
        return missing;
      }
      await this.#query(
        transaction,
        `DELETE FROM guide_recommendation_sets
          WHERE owner_kind = :kind AND owner_id = :ownerId AND version = :version`,
        { kind: owner.kind, ownerId: owner.id, version },
      );
      await this.#query(
        transaction,
        `INSERT INTO guide_recommendation_sets (owner_kind, owner_id, version)
         VALUES (:kind, :ownerId, :version)`,
        { kind: owner.kind, ownerId: owner.id, version },
      );
      await rows.reduce(async (previous, row, position) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO guide_recommendation_publications (
             owner_kind, owner_id, version, recommendation_id,
             text_pt, text_en, population_pt, population_en,
             evidence_kind_pt, evidence_kind_en, citation_id, citation_class,
             title, journal, year, public_id, position
           ) VALUES (
             :kind, :ownerId, :version, :recommendationId,
             :textPt, :textEn, :populationPt, :populationEn,
             :evidenceKindPt, :evidenceKindEn, :citationId, :citationClass,
             :title, :journal, :year, :publicId, :position
           )`,
          {
            kind: owner.kind,
            ownerId: owner.id,
            version,
            recommendationId: row.id,
            textPt: row.textPt,
            textEn: row.textEn,
            populationPt: row.populationPt,
            populationEn: row.populationEn,
            evidenceKindPt: row.evidenceKindPt,
            evidenceKindEn: row.evidenceKindEn,
            citationId: row.citationId,
            citationClass: row.citation?.citationClass ?? null,
            title: row.citation?.title ?? null,
            journal: row.citation?.journal ?? null,
            year: row.citation?.year ?? null,
            publicId: row.citation?.publicId ?? null,
            position,
          },
        );
      }, Promise.resolve());
      return [];
    });
  }

  async restore(owner: RecommendationOwner, version: number): Promise<void> {
    await this.#asOperator(async (transaction) => {
      await this.#lockOwner(transaction, owner);
      const sets = await this.#query(
        transaction,
        `SELECT version FROM guide_recommendation_sets
          WHERE owner_kind = :kind AND owner_id = :ownerId AND version = :version`,
        { kind: owner.kind, ownerId: owner.id, version },
      );
      if (sets.length === 0) {
        return;
      }
      const column = owner.kind === 'product' ? 'product_id' : 'article_id';
      await this.#query(
        transaction,
        `DELETE FROM guide_recommendations WHERE ${column} = :ownerId`,
        { ownerId: owner.id },
      );
      const rows = await this.#query(
        transaction,
        `SELECT recommendation_id, text_pt, text_en, population_pt, population_en,
                evidence_kind_pt, evidence_kind_en, citation_id
           FROM guide_recommendation_publications
          WHERE owner_kind = :kind AND owner_id = :ownerId AND version = :version
          ORDER BY position`,
        { kind: owner.kind, ownerId: owner.id, version },
      );
      await rows.reduce(async (previous, row) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO guide_recommendations (
             id, product_id, article_id, text_pt, text_en, population_pt, population_en,
             evidence_kind_pt, evidence_kind_en, citation_id
           ) VALUES (
             :id, :productId, :articleId, :textPt, :textEn, :populationPt, :populationEn,
             :evidenceKindPt, :evidenceKindEn, :citationId
           )`,
          {
            id: row.recommendation_id,
            productId: owner.kind === 'product' ? owner.id : null,
            articleId: owner.kind === 'article' ? owner.id : null,
            textPt: row.text_pt,
            textEn: row.text_en,
            populationPt: row.population_pt,
            populationEn: row.population_en,
            evidenceKindPt: row.evidence_kind_pt,
            evidenceKindEn: row.evidence_kind_en,
            citationId: row.citation_id,
          },
        );
      }, Promise.resolve());
    });
  }

  publicForProduct(productId: string): Promise<StoredRecommendation[]> {
    return this.#asPublic((transaction) => this.#publishedRows(
      transaction,
      { kind: 'product', id: productId },
    ));
  }

  async publicForArticle(slug: string): Promise<StoredRecommendation[]> {
    return this.#asPublic(async (transaction) => {
      const found = await this.#query(
        transaction,
        `SELECT latest.entry_id AS id
           FROM (
             SELECT DISTINCT ON (entry_id) entry_id, snapshot
               FROM publications
              WHERE kind = 'article'
              ORDER BY entry_id, version DESC
           ) latest
           JOIN guide_articles a ON a.id = latest.entry_id
          WHERE latest.snapshot->>'slug' = :slug
            AND a.state = 'published'`,
        { slug },
      );
      const article = found[0];
      if (!article) {
        return [];
      }
      return this.#publishedRows(transaction, { kind: 'article', id: String(article.id) });
    });
  }

  async #publishedRows(
    transaction: Transaction,
    owner: RecommendationOwner,
  ): Promise<StoredRecommendation[]> {
    const versions = await this.#query(
      transaction,
      `SELECT COALESCE(MAX(version), 0) AS version FROM publications
        WHERE kind = :kind AND entry_id = :ownerId`,
      { kind: owner.kind, ownerId: owner.id },
    );
    const publishedVersion = Number(versions[0]?.version ?? 0);
    const sets = await this.#query(
      transaction,
      `SELECT COALESCE(MAX(version), 0) AS version FROM guide_recommendation_sets
        WHERE owner_kind = :kind AND owner_id = :ownerId AND version <= :publishedVersion`,
      { kind: owner.kind, ownerId: owner.id, publishedVersion },
    );
    const version = Number(sets[0]?.version ?? 0);
    if (version === 0) {
      return [];
    }
    const rows = await this.#query(
      transaction,
      `SELECT recommendation_id, text_pt, text_en, population_pt, population_en,
              evidence_kind_pt, evidence_kind_en, citation_id, citation_class,
              title, journal, year, public_id
         FROM guide_recommendation_publications
        WHERE owner_kind = :kind AND owner_id = :ownerId AND version = :version
        ORDER BY position`,
      { kind: owner.kind, ownerId: owner.id, version },
    );
    return rows.flatMap((row) => {
      const citation = row.citation_id ? PostgresRecommendationStore.#citation({
        id: row.citation_id,
        product_id: owner.id,
        citation_class: row.citation_class,
        title: row.title,
        journal: row.journal,
        year: row.year,
        public_id: row.public_id,
      }) : null;
      if (!GuideRecommendation.publicationLinked(citation)) {
        return [];
      }
      return [{
        id: String(row.recommendation_id),
        published: true,
        textPt: String(row.text_pt),
        textEn: String(row.text_en),
        populationPt: String(row.population_pt),
        populationEn: String(row.population_en),
        evidenceKindPt: String(row.evidence_kind_pt),
        evidenceKindEn: String(row.evidence_kind_en),
        citationId: row.citation_id === null ? null : String(row.citation_id),
        citation,
      }];
    });
  }

  async #rows(
    transaction: Transaction,
    owner: RecommendationOwner,
  ): Promise<StoredRecommendation[]> {
    const column = owner.kind === 'product' ? 'product_id' : 'article_id';
    const rows = await this.#query(
      transaction,
      `SELECT r.id, r.text_pt, r.text_en, r.population_pt, r.population_en,
              r.evidence_kind_pt, r.evidence_kind_en, r.citation_id,
              c.id AS citation_row, c.product_id, c.citation_class, c.title, c.journal,
              c.year, c.public_id,
              EXISTS (
                SELECT 1 FROM guide_recommendation_publications rp
                 WHERE rp.owner_kind = :kind AND rp.owner_id = :ownerId
                   AND rp.recommendation_id = r.id
                   AND rp.version = (
                     SELECT MAX(s.version) FROM guide_recommendation_sets s
                      WHERE s.owner_kind = :kind AND s.owner_id = :ownerId
                        AND s.version <= (
                          SELECT COALESCE(MAX(p.version), 0) FROM publications p
                           WHERE p.kind = :kind AND p.entry_id = :ownerId
                        )
                   )
                   AND (rp.text_pt, rp.text_en, rp.population_pt, rp.population_en,
                        rp.evidence_kind_pt, rp.evidence_kind_en, rp.citation_id)
                       IS NOT DISTINCT FROM
                       (r.text_pt, r.text_en, r.population_pt, r.population_en,
                        r.evidence_kind_pt, r.evidence_kind_en, r.citation_id)
                   AND CASE WHEN :kind = 'product'
                     THEN EXISTS (SELECT 1 FROM products p WHERE p.id = :ownerId AND p.lifecycle = 'published')
                     ELSE EXISTS (SELECT 1 FROM guide_articles a WHERE a.id = :ownerId AND a.state = 'published')
                   END
              ) AS published
         FROM guide_recommendations r
         LEFT JOIN product_citations c ON c.id = r.citation_id
        WHERE r.${column} = :ownerId
        ORDER BY r.created_at`,
      { ownerId: owner.id, kind: owner.kind },
    );
    return rows.map((row) => {
      const citation = row.citation_row ? PostgresRecommendationStore.#citation({
        id: row.citation_row,
        product_id: row.product_id,
        citation_class: row.citation_class,
        title: row.title,
        journal: row.journal,
        year: row.year,
        public_id: row.public_id,
      }) : null;
      return {
        id: String(row.id),
        published: row.published === true,
        textPt: String(row.text_pt),
        textEn: String(row.text_en),
        populationPt: String(row.population_pt),
        populationEn: String(row.population_en),
        evidenceKindPt: String(row.evidence_kind_pt),
        evidenceKindEn: String(row.evidence_kind_en),
        citationId: row.citation_id === null ? null : String(row.citation_id),
        citation,
      };
    });
  }

  async #citationRows(
    transaction: Transaction,
    owner: RecommendationOwner,
  ): Promise<LinkableCitation[]> {
    const sql = owner.kind === 'product'
      ? `SELECT id, product_id, citation_class, title, journal, year, public_id
           FROM product_citations WHERE product_id = :ownerId ORDER BY created_at`
      : `SELECT c.id, c.product_id, c.citation_class, c.title, c.journal, c.year, c.public_id
           FROM product_citations c
           JOIN guide_articles a ON a.id = :ownerId
          WHERE c.product_id = ANY (a.related_products)
          ORDER BY c.created_at`;
    const rows = await this.#query(transaction, sql, { ownerId: owner.id });
    return rows.map((row) => PostgresRecommendationStore.#citation(row));
  }

  async #lockOwner(transaction: Transaction, owner: RecommendationOwner): Promise<void> {
    const sql = owner.kind === 'product'
      ? 'SELECT id FROM products WHERE id = :id FOR UPDATE'
      : 'SELECT id FROM guide_articles WHERE id = :id FOR UPDATE';
    await this.#query(transaction, sql, { id: owner.id });
  }

  static #citation(row: QueryRow): LinkableCitation {
    const citation: RecommendationCitation = {
      id: String(row.id),
      citationClass: String(row.citation_class),
      title: String(row.title ?? ''),
      journal: row.journal === null || row.journal === undefined ? null : String(row.journal),
      year: row.year === null || row.year === undefined ? null : Number(row.year),
      publicId: row.public_id === null || row.public_id === undefined
        ? null
        : String(row.public_id),
    };
    return { ...citation, productId: String(row.product_id) };
  }

  async #asOperator<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      return work(transaction);
    });
  }

  async #asPublic<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      return work(transaction);
    });
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<QueryRow[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as QueryRow[];
  }
}
