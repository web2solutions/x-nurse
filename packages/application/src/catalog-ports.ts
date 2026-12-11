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

/**
 * Structured fields the compound import keeps beside the short catalog facts (006/FR-022).
 * `sourceNotes` is source prose kept for the operator. A public read leaves it null.
 */
export type ProductProfile = {
  synonyms: readonly string[];
  productClass: string | null;
  externalId: string | null;
  doseFrequency: string | null;
  cycleMinWeeks: number | null;
  cycleMaxWeeks: number | null;
  pctRequired: boolean;
  ancillaryRequired: boolean;
  weeklyDecayFactor: number | null;
  maxEfficacyWeeks: number | null;
  muscleGrowthScore: number | null;
  fatLossScore: number | null;
  strengthScore: number | null;
  enduranceScore: number | null;
  recoveryScore: number | null;
  cognitionScore: number | null;
  leanMassGainPerWeekMaleLb: number | null;
  leanMassGainPerWeekFemaleLb: number | null;
  fatLossPerWeekMaleLb: number | null;
  fatLossPerWeekFemaleLb: number | null;
  sourceNotes: string | null;
};

/** A profile with nothing imported. */
export class CatalogProfile {
  static blank(): ProductProfile {
    return {
      synonyms: [],
      productClass: null,
      externalId: null,
      doseFrequency: null,
      cycleMinWeeks: null,
      cycleMaxWeeks: null,
      pctRequired: false,
      ancillaryRequired: false,
      weeklyDecayFactor: null,
      maxEfficacyWeeks: null,
      muscleGrowthScore: null,
      fatLossScore: null,
      strengthScore: null,
      enduranceScore: null,
      recoveryScore: null,
      cognitionScore: null,
      leanMassGainPerWeekMaleLb: null,
      leanMassGainPerWeekFemaleLb: null,
      fatLossPerWeekMaleLb: null,
      fatLossPerWeekFemaleLb: null,
      sourceNotes: null,
    };
  }
}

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
  contentOrigin: string;
  importedAt: Date | null;
  profile: ProductProfile;
  updatedAt: Date;
  publishedAt: Date | null;
  /** Persisted import document; the HTTP contract validates its public projection. */
  guide?: unknown;
  /** Internal provenance bit used to fail closed before a list summary exposes imported text. */
  hasGuide?: boolean;
  /** Short guide fields the public list searches and sorts by; read only for list summaries. */
  searchIndex?: Record<string, unknown>;
};

/** One catalog row the seed is ready to write (006/FR-022, FR-024). */
export type CatalogSnapshotDraft = {
  slug: string;
  name: string;
  type: 'peptide' | 'steroid' | 'SARM' | 'supplement' | 'supply';
  categorySlug: string;
  categoryNameEn: string;
  categoryNamePt: string;
  halfLife: string | null;
  primaryRoute: string | null;
  texts: ProductDraft['texts'];
  profile: ProductProfile;
};

export type CatalogSnapshotReport = {
  created: string[];
  updated: string[];
  unchanged: string[];
  skipped: string[];
  rejected: { name: string; reason: string }[];
};

/** Writes the compound snapshot in one transaction. It does not open a network connection. */
export interface CatalogSnapshotStore {
  apply(rows: readonly CatalogSnapshotDraft[], at: Date): Promise<CatalogSnapshotReport>;
}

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
