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
    await this.#asOperator((transaction) => this.#query(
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
    ));
  }

  list(owner: RecommendationOwner): Promise<StoredRecommendation[]> {
    return this.#asOperator((transaction) => this.#rows(transaction, owner));
  }

  citations(owner: RecommendationOwner): Promise<LinkableCitation[]> {
    return this.#asOperator((transaction) => this.#citationRows(transaction, owner));
  }

  async remove(owner: RecommendationOwner, recommendationId: string): Promise<boolean> {
    const column = owner.kind === 'product' ? 'product_id' : 'article_id';
    const rows = await this.#asOperator((transaction) => this.#query(
      transaction,
      `DELETE FROM guide_recommendations
        WHERE id = :recommendationId AND ${column} = :ownerId
        RETURNING id`,
      { recommendationId, ownerId: owner.id },
    ));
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

  async markPublished(owner: RecommendationOwner): Promise<void> {
    const column = owner.kind === 'product' ? 'product_id' : 'article_id';
    await this.#asOperator((transaction) => this.#query(
      transaction,
      `UPDATE guide_recommendations SET published = true WHERE ${column} = :ownerId`,
      { ownerId: owner.id },
    ));
  }

  publicForProduct(productId: string): Promise<StoredRecommendation[]> {
    return this.#asPublic((transaction) => this.#rows(
      transaction,
      { kind: 'product', id: productId },
      true,
    ));
  }

  async publicForArticle(slug: string): Promise<StoredRecommendation[]> {
    return this.#asPublic(async (transaction) => {
      const found = await this.#query(
        transaction,
        'SELECT id FROM guide_articles WHERE slug = :slug AND state = \'published\'',
        { slug },
      );
      const article = found[0];
      if (!article) {
        return [];
      }
      return this.#rows(transaction, { kind: 'article', id: String(article.id) }, true);
    });
  }

  async #rows(
    transaction: Transaction,
    owner: RecommendationOwner,
    publishedOnly = false,
  ): Promise<StoredRecommendation[]> {
    const column = owner.kind === 'product' ? 'product_id' : 'article_id';
    const rows = await this.#query(
      transaction,
      `SELECT r.id, r.text_pt, r.text_en, r.population_pt, r.population_en,
              r.evidence_kind_pt, r.evidence_kind_en, r.citation_id,
              c.id AS citation_row, c.product_id, c.citation_class, c.title, c.journal,
              c.year, c.public_id
         FROM guide_recommendations r
         LEFT JOIN product_citations c ON c.id = r.citation_id
        WHERE r.${column} = :ownerId
          AND (:publishedOnly = false OR r.published = true)
        ORDER BY r.created_at`,
      { ownerId: owner.id, publishedOnly },
    );
    return rows.flatMap((row) => {
      const citation = row.citation_row ? PostgresRecommendationStore.#citation({
        id: row.citation_row,
        product_id: row.product_id,
        citation_class: row.citation_class,
        title: row.title,
        journal: row.journal,
        year: row.year,
        public_id: row.public_id,
      }) : null;
      if (publishedOnly && !GuideRecommendation.publicationLinked(citation)) {
        return [];
      }
      return [{
        id: String(row.id),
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
