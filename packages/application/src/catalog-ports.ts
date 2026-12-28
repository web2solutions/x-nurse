import type { AuditRow, ProductTexts } from '@x-nurse/domain';

/** Ports of the catalog (XNU-80, 003/FR-005 to FR-008, FR-027; 005/FR-019, FR-023). */

export type ProductType = 'peptide' | 'steroid' | 'SARM' | 'supplement' | 'supply' | 'blend';

export type Lifecycle = 'draft' | 'published' | 'archived';

/** The signed-in operator behind a catalog call. */
export type OperatorContext = {
  operatorId: string;
  roles: string[];
  origin: string;
};

/** Publishing must identify the approved version and the operator who made it live. */
export type ProductTransition =
| { lifecycle: 'draft' | 'archived' }
| { lifecycle: 'published'; version: number; operator: OperatorContext };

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

export type ReconstitutionRow = {
  vial?: string | number | null | undefined;
  ml?: string | number | null | undefined;
  concentration?: string | number | null | undefined;
};

export type SyringeExample = {
  vial?: string | number | null | undefined;
  ml?: string | number | null | undefined;
  concentration?: string | number | null | undefined;
  units?: string | number | null | undefined;
  targetMcg?: string | number | null | undefined;
  targetUnit?: string | number | null | undefined;
  dosesPerVial?: string | number | null | undefined;
};

export type ProductDraft = {
  slug: string;
  name: string;
  type: ProductType;
  categoryId: string;
  facts: ProductFacts;
  texts: ProductTexts;
  /** Present only when the editor wrote the cycle the protocol reads. */
  doseFrequency?: string | null;
  cycleMinWeeks?: number | null;
  cycleMaxWeeks?: number | null;
  /** Present only when the editor wrote the reconstitution the member uses. */
  reconstitution?: ReconstitutionRow[] | null;
  syringe?: SyringeExample | null;
};

/** One formula component of a compounded product (001 §8): name, quantity, and unit. */
export type FormulaComponent = {
  name: string;
  quantity: number;
  unit: string;
};

/** Who sees a product (decision 0019 item 17): only the creator group, or everyone. */
export type ProductVisibility = 'group' | 'public';

export type ProductRecord = ProductDraft & {
  id: string;
  lifecycle: Lifecycle;
  contentOrigin: string;
  importedAt: Date | null;
  profile: ProductProfile;
  updatedAt: Date;
  publishedAt: Date | null;
  /** A group-created compounded product and its review record (decision 0019 item 17). */
  compounded: boolean;
  visibility: ProductVisibility;
  creatorGroupId: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  components: readonly FormulaComponent[];
  /** Binomial or published chemical name. Absent until a source states one. */
  scientificName?: string | null;
  /** Persisted import document; the HTTP contract validates its public projection. */
  guide?: unknown;
  /** Internal provenance bit used to fail closed before a list summary exposes imported text. */
  hasGuide?: boolean;
  /** Short guide fields the public list searches and sorts by; read only for list summaries. */
  searchIndex?: Record<string, unknown>;
};

/**
 * One component a blend names (006/FR-003 §8, decision 0019 item 12). The source id is always
 * kept; the link completes when a later import brings the component's product.
 */
export type BlendComponentDraft = {
  sourceId: string;
  amount: string;
};

/** One catalog row the seed is ready to write (006/FR-022, FR-024). */
export type CatalogSnapshotDraft = {
  slug: string;
  name: string;
  type: 'peptide' | 'steroid' | 'SARM' | 'supplement' | 'supply' | 'blend';
  categorySlug: string;
  categoryNameEn: string;
  categoryNamePt: string;
  halfLife: string | null;
  primaryRoute: string | null;
  texts: ProductDraft['texts'];
  profile: ProductProfile;
  /** Components of a blend; absent for every other type. */
  components?: readonly BlendComponentDraft[];
  /** Opaque contributing source; the snapshot default is `imported-snapshot`. */
  sourceKey?: string;
  /** Extra contributing values with their citations (003/FR-031). */
  contributions?: readonly CatalogContribution[];
};

/** One contributing value the snapshot records beside the working fields. */
export type CatalogContribution = {
  field: string;
  value: string;
  class: string;
  sourceKey: string;
  citationCid?: string | null;
  citationTitle?: string | null;
  citationJournal?: string | null;
  citationYear?: number | null;
  citationPublicId?: string | null;
};

/** Two catalog records left unmerged (003/FR-031, decision 0007). */
export type CatalogIdentityPairDraft = {
  leftSlug: string;
  rightSlug: string;
  reason: string;
};

export type CatalogSnapshotReport = {
  created: string[];
  updated: string[];
  unchanged: string[];
  skipped: string[];
  rejected: { name: string; reason: string }[];
  /** `blend: source id` of every component link left open by this run (0019 item 12). */
  missingComponents: string[];
};

/** Writes the compound snapshot in one transaction. It does not open a network connection. */
export interface CatalogSnapshotStore {
  apply(rows: readonly CatalogSnapshotDraft[], at: Date): Promise<CatalogSnapshotReport>;
  recordIdentityPairs(pairs: readonly CatalogIdentityPairDraft[], at: Date): Promise<void>;
}

export type SaveOutcome = 'saved' | 'slug_taken' | 'category_missing' | 'not_found';

/**
 * One immutable product publication (003/FR-009, AC-009.1; decision 0019 item 13): the content
 * snapshot as it was published, who published, and when. The version numbers one product's
 * publications from 1 up.
 */
export type ProductPublication = {
  version: number;
  snapshot: ProductDraft;
  publishedBy: string | null;
  publishedAt: Date;
};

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
  setLifecycle(id: string, change: ProductTransition, at: Date): Promise<void>;
  /**
   * The source ids of the blend's component links still open, empty for a non-blend or a
   * complete one (0019 item 12). Publishing refuses while the list is not empty.
   */
  unresolvedBlendComponents(id: string): Promise<string[]>;
  /** Records the publication of a product and answers its version number (003/FR-009). */
  recordPublication(
    id: string,
    snapshot: ProductDraft,
    publishedBy: string,
    at: Date,
  ): Promise<number>;
  /** Drops a version when recommendation capture or audited activation fails. */
  discardPublication(id: string, version: number): Promise<void>;
  /** Every publication of a product, newest first. */
  publicationHistory(id: string): Promise<ProductPublication[]>;
  /**
   * Group products waiting for review (decision 0019 item 17): compounded and still without
   * a review record.
   */
  groupProductsForReview(): Promise<ProductRecord[]>;
  /** Records the review of a group product: the visibility decided, who decided, and when. */
  setReview(
    id: string,
    visibility: ProductVisibility,
    reviewedBy: string,
    at: Date,
  ): Promise<'updated' | 'not_found'>;
  audit(row: AuditRow): Promise<void>;
}

/**
 * Group-scoped catalog access (001/FR-006, decision 0019 item 17); every call runs as the
 * customer database role with the group set, so row-level security scopes the reads and
 * refuses an insert for another group.
 */
export interface GroupCatalogStore {
  /**
   * The household catalog: the published public catalog plus the group's own compounded
   * products, with their composition.
   */
  householdProducts(groupId: string): Promise<ProductRecord[]>;
  /** Inserts the group's compounded product and its formula components, in one transaction. */
  createCompounded(
    groupId: string,
    product: {
      id: string;
      slug: string;
      name: string;
      createdAt: Date;
    },
    components: readonly FormulaComponent[],
  ): Promise<'created' | 'slug_taken' | 'category_missing'>;
}

/** Public catalog reads; the database shows only published products to this role. */
export interface PublicCatalogStore {
  publishedProducts(type?: ProductType): Promise<ProductRecord[]>;
  publishedProduct(slug: string): Promise<ProductRecord | null>;
  categories(): Promise<CategoryRecord[]>;
}
