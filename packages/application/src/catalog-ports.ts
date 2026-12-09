import type { AuditRow, ProductTexts } from '@x-nurse/domain';

/** Ports of the catalog (XNU-80, 003/FR-005 to FR-008, FR-027; 005/FR-019, FR-023). */

export type ProductType = 'peptide' | 'steroid' | 'SARM' | 'supplement' | 'supply';

export type Lifecycle = 'draft' | 'published' | 'archived';

export type CategoryRecord = {
  id: string;
  slug: string;
  nameEn: string;
  namePt: string;
  color: string | null;
};

export type ProductFacts = {
  evidenceGrade: 'A' | 'B' | 'C' | 'D' | null;
  safetyGrade: 'A' | 'B' | 'C' | 'D' | null;
  regulatoryStatus: string | null;
  halfLife: string | null;
  vialSize: string | null;
  commonDose: string | null;
  primaryRoute: string | null;
  storageTemperature: string | null;
  needsRefrigeration: boolean;
  /** Days a sealed unit keeps; null when unknown (001 §8 inventory defaults). */
  sealedShelfDays: number | null;
  /** Days a reconstituted or opened unit keeps; null when unknown. */
  reconstitutedShelfDays: number | null;
};

export type ProductDraft = {
  slug: string;
  name: string;
  type: ProductType;
  categoryId: string;
  facts: ProductFacts;
  texts: ProductTexts;
};

export type ProductRecord = ProductDraft & {
  id: string;
  lifecycle: Lifecycle;
  updatedAt: Date;
  publishedAt: Date | null;
  /** Persisted import document; the HTTP contract validates its public projection. */
  guide?: unknown;
  /** Internal provenance bit used to fail closed before a list summary exposes imported text. */
  hasGuide?: boolean;
  /** Short guide fields the public list searches and sorts by; read only for list summaries. */
  searchIndex?: Record<string, unknown>;
};

export type SaveOutcome = 'saved' | 'slug_taken' | 'category_missing' | 'not_found';

/** Operator-side catalog access; every call runs as the operator database role. */
export interface CatalogStore {
  categories(): Promise<CategoryRecord[]>;
  createCategory(category: CategoryRecord): Promise<'created' | 'slug_taken'>;
  products(filter: { type?: ProductType; lifecycle?: Lifecycle }): Promise<ProductRecord[]>;
  product(id: string): Promise<ProductRecord | null>;
  /** Inserts or updates the product and replaces its texts, in one transaction. */
  saveProduct(
    id: string,
    draft: ProductDraft,
    editedAt: Date,
    create: boolean,
  ): Promise<SaveOutcome>;
  setLifecycle(id: string, lifecycle: Lifecycle, at: Date): Promise<void>;
  audit(row: AuditRow): Promise<void>;
}

/** Public catalog reads; the database shows only published products to this role. */
export interface PublicCatalogStore {
  publishedProducts(type?: ProductType): Promise<ProductRecord[]>;
  publishedProduct(slug: string): Promise<ProductRecord | null>;
  categories(): Promise<CategoryRecord[]>;
}
