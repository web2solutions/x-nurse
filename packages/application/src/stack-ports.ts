import type { ProductType } from './catalog-ports';

/** A stack cites products. It is not a product and not a dose offer (006/FR-024). */

export type StackSpan = 'week' | 'day';

export type StackPhaseDraft = {
  label: string;
  weekFrom: number;
  weekTo: number;
  span: StackSpan;
};

export type StackMemberDraft = {
  slug: string;
  name: string;
  weekFrom: number | null;
  weekTo: number | null;
  span: StackSpan;
  doseMin: number;
  doseMax: number;
  unit: string;
  frequency: string | null;
  note: string | null;
};

export type StackDraft = {
  slug: string;
  name: string;
  categories: string[];
  risk: string | null;
  summary: string;
  phases: StackPhaseDraft[];
  members: StackMemberDraft[];
};

export type StackMemberView = StackMemberDraft & { productType: ProductType | null };

export type StackView = Omit<StackDraft, 'members'> & { members: StackMemberView[] };

export type StackSummary = {
  slug: string;
  name: string;
  categories: string[];
  risk: string | null;
  summary: string;
  weekFrom: number | null;
  weekTo: number | null;
  span: StackSpan | null;
  compounds: number;
  memberSlugs: string[];
  /** True only when the operator marked the stack as a harm-control stack. */
  controlStack: boolean;
};

export type StackWriteReport = {
  created: string[];
  updated: string[];
  unchanged: string[];
};

export interface StackCatalogStore {
  apply(rows: readonly StackDraft[], at: Date): Promise<StackWriteReport>;
  published(): Promise<StackSummary[]>;
  publishedBySlug(slug: string): Promise<StackView | null>;
  markControl(slug: string, marked: boolean): Promise<boolean>;
}
