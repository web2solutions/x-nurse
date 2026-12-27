import type {
  AuditRow, DietLimits, RecipeContent, RecipeDifference, RecipeFindings, RecipeNutrient,
  RecipeReviewDecision, RecipeReviewStanding, RecipeReviewState,
} from '@x-nurse/domain';

export type ReviewedRecipe = {
  id: string;
  slug: string;
  standing: RecipeReviewStanding;
  /** Grows with each change, so a decision names the state it was taken on (037/FR-016). */
  revision: number;
  notes: readonly string[];
  /** The version to review. */
  content: RecipeContent;
  /** The operator who wrote that version. Null when it came with the file. */
  writtenBy: string | null;
  firstSeenAt: Date;
  /** What members read. Null when they do not see the recipe. */
  shown: RecipeContent | null;
};

export type ReviewFood = {
  /** Whether it left the catalog, so no recipe with it can be approved. */
  retired: boolean;
  category: string | null;
  per100: Readonly<Partial<Record<RecipeNutrient, number>>>;
};

export type MenuSlot = {
  diet: string;
  dayKind: string;
  occasion: string;
  recipeId: string;
  /** The refused dish whose place this one took. Null on a dish of the file. */
  originalId: string | null;
};

/** The whole review, read at one moment. */
export type RecipeBook = {
  recipes: readonly ReviewedRecipe[];
  /** The foods of the catalog by name, with the ones that left it. */
  foods: ReadonlyMap<string, ReviewFood>;
  diets: readonly { slug: string; name: string; limits: DietLimits | null }[];
  menus: readonly MenuSlot[];
};

export type RecipeMoment = { standing: RecipeReviewStanding; menus: readonly MenuSlot[] };

export type LastDecision = {
  id: string;
  decision: RecipeReviewDecision | 'undo';
  operatorId: string;
  at: Date;
  /** The revision that the decision left. */
  revision: number;
  before: RecipeMoment;
};

export type RecipeChange = {
  recipe: ReviewedRecipe;
  before: RecipeMoment;
  after: RecipeMoment;
  /** A version that an operator wrote now. */
  written: RecipeContent | null;
  decision: {
    id: string;
    kind: RecipeReviewDecision | 'undo';
    note: string | null;
    undoes: string | null;
    versionId: string;
  } | null;
  operatorId: string;
  at: Date;
  audit: readonly RecipeAuditRow[];
};

export type RecipeAuditRow = Omit<AuditRow, 'before' | 'after'> & {
  before: Record<string, string>;
  after: Record<string, string>;
};

export type RecipeHistoryEntry = {
  id: string;
  kind: RecipeReviewDecision | 'undo' | 'written' | 'arrived';
  at: Date;
  /** Null when the version came with the file. */
  operator: string | null;
  note: string | null;
  versionId: string;
  /** A decision that was undone in time. */
  undone: boolean;
};

export interface RecipeReviewStore {
  book(): Promise<RecipeBook>;
  history(recipeId: string): Promise<RecipeHistoryEntry[]>;
  /** The same recipe and content always have the same id. */
  versionId(recipeId: string, content: RecipeContent): string;
  /** Reads and writes with every other writer waiting. Nothing is written without a change. */
  change<T>(
    recipeId: string,
    work: (book: RecipeBook, last: LastDecision | null) => { result: T; change?: RecipeChange },
  ): Promise<T>;
  audit(row: AuditRow): Promise<void>;
}

export type ShownReviewState = RecipeReviewState | 'blocked';

export type RecipeReviewFilter = {
  q?: string | undefined;
  state?: ShownReviewState | undefined;
  occasion?: string | undefined;
  diet?: string | undefined;
};

export type RecipeReviewEntry = {
  id: string;
  name: string;
  state: ShownReviewState;
  occasion: string;
  calories: number | null;
  published: boolean;
};

export type RecipeReviewList = {
  counts: { state: ShownReviewState; count: number }[];
  recipes: RecipeReviewEntry[];
};

export type RecipeRule = {
  reason: 'food' | NonNullable<RecipeFindings['broken']>['reason'];
  detail: string;
};

export type RecipeReviewDetail = RecipeReviewEntry & {
  slug: string;
  revision: number;
  content: RecipeContent;
  /** The group of each food, for the drawing. Null when the catalog lacks the food. */
  categories: Record<string, string | null>;
  writtenBy: string | null;
  firstSeenAt: Date;
  findings: Omit<RecipeFindings, 'broken'>;
  broken: RecipeRule | null;
  notes: readonly string[];
  /** What members read differently. Empty when they read this version or none. */
  differences: RecipeDifference[];
  menus: { diet: string; dayKind: string; occasion: string }[];
  history: RecipeHistoryEntry[];
};

export type RecipeImpactDay = {
  diet: string;
  dietName: string;
  dayKind: string;
  occasion: string;
  options: { id: string; name: string; calories: number | null }[];
};

export type RecipeImpact = {
  days: RecipeImpactDay[];
  /** How many published recipes each diet keeps without this one. */
  diets: { slug: string; name: string; left: number }[];
};

export type RecipeDecisionInput = {
  revision: number;
  decision: RecipeReviewDecision;
  note?: string | undefined;
  replacements?: readonly { diet: string; dayKind: string; recipeId: string }[] | undefined;
};

export type RecipeReviewOutcome<T> =
  | { status: 'ok'; value: T }
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'conflict'; code: 'changed' }
  | { status: 'refused'; code: 'rule' | 'last_of_diet' | 'replacement'; details: string[] };
