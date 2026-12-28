/** What is known about a recipe of the catalog (037, section 8). Blocked is computed. */
export type RecipeReviewState = (
  'waiting' | 'reread' | 'approved' | 'correct' | 'refused' | 'retired'
);

export type RecipeReviewDecision = 'approve' | 'correct' | 'refuse';

/** How the recipe file says that a recipe was read. Null while nobody read it. */
export type RecipeFileReview = 'one-by-one' | 'bulk' | null;

export type RecipeReviewStanding = {
  readonly state: RecipeReviewState;
  /** The version to review. */
  readonly versionId: string;
  /** The version that members see. Null when they do not see the recipe. */
  readonly shownVersionId: string | null;
  /** The last version that the file brought. */
  readonly fileVersionId: string | null;
  readonly inFile: boolean;
};

/** A decision that still counts, the oldest first. An undone one is left out. */
export type TakenDecision = {
  readonly versionId: string;
  readonly decision: RecipeReviewDecision;
};

export type RecipeArrival = {
  readonly versionId: string;
  readonly review: RecipeFileReview;
  /** Whether the version keeps every rule of 029 and all its foods are in the catalog. */
  readonly keepsRules: boolean;
};

const fileStates = { 'one-by-one': 'approved', bulk: 'reread' } as const;

/** The one place that says which state follows a decision or an import, and what members see. */
export default class RecipeReviewPolicy {
  static readonly stateOf = {
    approve: 'approved', correct: 'correct', refuse: 'refused',
  } as const satisfies Record<RecipeReviewDecision, RecipeReviewState>;

  static decide(
    now: RecipeReviewStanding,
    decision: RecipeReviewDecision,
  ): RecipeReviewStanding {
    const shown = { approve: now.versionId, correct: now.shownVersionId, refuse: null };
    return {
      ...now, state: RecipeReviewPolicy.stateOf[decision], shownVersionId: shown[decision],
    };
  }

  /** A preparation that an operator wrote. Members keep what they had (FR-027). */
  static edit(now: RecipeReviewStanding, versionId: string): RecipeReviewStanding {
    return { ...now, state: 'waiting', versionId };
  }

  /** The recipe of the file, against what is stored and what operators decided (FR-017). */
  static arrive(
    now: RecipeReviewStanding | null,
    taken: readonly TakenDecision[],
    arrival: RecipeArrival,
  ): RecipeReviewStanding {
    const { versionId } = arrival;
    const file = { fileVersionId: versionId, inFile: true };
    if (now === null || !RecipeReviewPolicy.#touched(now, taken)) {
      // A food that leaves, or a rule that changes, does not hide what members already see. It
      // is a point to look at (section 10).
      const stays = now?.shownVersionId === versionId;
      const read = RecipeReviewPolicy.#fromFile({
        ...arrival, keepsRules: arrival.keepsRules || stays,
      });
      // A new version that breaks a rule waits, and members keep the one that they had.
      const broken = arrival.review !== null && !arrival.keepsRules;
      return {
        ...read,
        shownVersionId: broken ? now?.shownVersionId ?? null : read.shownVersionId,
        versionId,
        ...file,
      };
    }
    if (versionId === now.fileVersionId && now.state !== 'retired') {
      return { ...now, ...file };
    }
    const earlier = [...taken].reverse()
      .find((one) => one.versionId === versionId);
    const arrived = { ...now, versionId, ...file };
    return earlier === undefined || (earlier.decision === 'approve' && !arrival.keepsRules)
      ? { ...arrived, state: 'waiting' }
      : RecipeReviewPolicy.decide(arrived, earlier.decision);
  }

  /** The recipe is not in the file any more (FR-019). */
  static leave(
    now: RecipeReviewStanding,
    taken: readonly TakenDecision[],
  ): RecipeReviewStanding {
    return taken.at(-1)?.decision === 'approve'
      ? { ...now, inFile: false }
      : {
        ...now, state: 'retired', shownVersionId: null, inFile: false,
      };
  }

  /** Whether an operator decided about the recipe or wrote a version of it. */
  static #touched(now: RecipeReviewStanding, taken: readonly TakenDecision[]): boolean {
    return taken.length > 0 || now.versionId !== now.fileVersionId;
  }

  static #fromFile(
    { versionId, review, keepsRules }: RecipeArrival,
  ): Pick<RecipeReviewStanding, 'state' | 'shownVersionId'> {
    return review === null || !keepsRules
      ? { state: 'waiting', shownVersionId: null }
      : { state: fileStates[review], shownVersionId: versionId };
  }
}
