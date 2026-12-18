/** Ports of the training use cases (007/plan §4, §5). Adapters implement them on Postgres. */

import type {
  Level, Muscle, Pattern, PlanAnswers,
} from '@x-nurse/domain';

export type LineInput = {
  exerciseName: string;
  setCount: number;
  repLow: number;
  repHigh: number;
  restSeconds: number | null;
};

export type DayInput = {
  label: string;
  lines: LineInput[];
};

export type StoredLine = LineInput & { id: string };

export type StoredDay = { id: string; label: string; lines: StoredLine[] };

export type ProgramRecord = {
  id: string;
  title: string;
  sourceKey: string;
  externalId: string;
  retiredAt: Date | null;
  operatorEditedAt: Date | null;
  confirmedFields: string[];
  days: StoredDay[];
};

export type RoutineLine = StoredLine & { targetLoadKg: number | null };

export type RoutineDay = { id: string; label: string; lines: RoutineLine[] };

/** The wizard answers that built a routine (016/FR-008). */
export type RoutinePlan = PlanAnswers;

/** Where a plan came from (016/FR-020). */
export type PlanOrigin = 'wizard' | 'team' | 'own';

/** ISO weekdays, 1 = Monday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type RoutineRecord = {
  id: string;
  memberId: string;
  title: string;
  createdAt: Date;
  days: RoutineDay[];
  /** Absent or null for a routine built by hand or started from a program. */
  plan?: RoutinePlan | null;
  /** Absent means `own`. */
  origin?: PlanOrigin;
  /** The training weekdays (016/FR-022); null or absent means the default for its days. */
  weekdays?: Weekday[] | null;
  archivedAt?: Date | null;
};

/** One stretch during which a plan was the active one (016/FR-020, FR-021). */
export type PlanActivation = { routineId: string; startedAt: Date; endedAt: Date | null };

/** The shared program catalog. The member view never carries the source identifiers. */
export interface ProgramStore {
  listCatalog(): Promise<ProgramRecord[]>;
  /** The whole catalog, retired rows included, for the backoffice review list. */
  listForBackoffice(): Promise<ProgramRecord[]>;
  find(id: string): Promise<ProgramRecord | null>;
  findBySource(sourceKey: string, externalId: string): Promise<ProgramRecord | null>;
  save(program: ProgramRecord): Promise<void>;
  retire(id: string, at: Date): Promise<void>;
  edit(
    id: string,
    patch: { title?: string | undefined; days?: DayInput[] | undefined },
    at: Date,
  ): Promise<void>;
}

export interface RoutineStore {
  list(memberId: string): Promise<RoutineRecord[]>;
  find(memberId: string, id: string): Promise<RoutineRecord | null>;
  save(routine: RoutineRecord): Promise<void>;
  setTargetLoad(memberId: string, lineId: string, loadKg: number | null): Promise<boolean>;
  deleteAll(memberId: string): Promise<void>;
  /** The member's active plan, whatever its origin (016/FR-020). */
  activePlan(memberId: string): Promise<RoutineRecord | null>;
  /** Saves the routine and makes it the active plan, ending the earlier one, all or nothing. */
  replacePlan(routine: RoutineRecord, at: Date): Promise<void>;
  /** Makes a routine of the member the active plan and unarchives it; false when not found. */
  activate(memberId: string, routineId: string, at: Date): Promise<boolean>;
  /** Archives a routine; it stops being the active plan. False when not found. */
  archive(memberId: string, routineId: string, at: Date): Promise<boolean>;
  setWeekdays(memberId: string, routineId: string, weekdays: Weekday[] | null): Promise<boolean>;
  /** Every stretch of every plan of the member, oldest first. */
  activations(memberId: string): Promise<PlanActivation[]>;
}

export const setKinds = ['work', 'warm-up', 'drop', 'failure'] as const;

export type SetKind = (typeof setKinds)[number];

export type PlateBreakdown = {
  barKg: number;
  platesKg: number[];
  remainderKg: number;
};

export type SetRecord = {
  id: string;
  sessionId: string;
  position: number;
  exerciseName: string;
  primaryMuscle: string | null;
  loadKg: number;
  reps: number;
  kind: SetKind;
  rpe: number | null;
  supersetGroup: string | null;
  restSeconds: number | null;
  plates: PlateBreakdown | null;
};

export type TrainingSessionRecord = {
  id: string;
  memberId: string;
  status: 'draft' | 'completed';
  localDay: string;
  routineId: string | null;
  routineDayId: string | null;
  routineTitle: string | null;
  updatedAt: Date;
  completedAt: Date | null;
  sets: SetRecord[];
};

export interface SessionStore {
  create(session: TrainingSessionRecord): Promise<void>;
  find(memberId: string, id: string): Promise<TrainingSessionRecord | null>;
  addSet(set: SetRecord, updatedAt: Date): Promise<void>;
  complete(memberId: string, id: string, at: Date): Promise<void>;
  /** Every session of the member, drafts included; the owner share path uses it. */
  allSessions(memberId: string): Promise<TrainingSessionRecord[]>;
  completedSessions(memberId: string): Promise<TrainingSessionRecord[]>;
  /** Deletes drafts whose last update is older than the cutoff; returns how many. */
  deleteStaleDrafts(cutoff: Date): Promise<number>;
  deleteAll(memberId: string): Promise<void>;
}

export type TrainingPreferencesRecord = {
  memberId: string;
  barKg: number;
  loadStepKg: number;
  shareWithOwner: boolean;
  followCode: string | null;
};

export interface TrainingPreferencesStore {
  read(memberId: string): Promise<TrainingPreferencesRecord | null>;
  save(record: TrainingPreferencesRecord): Promise<void>;
  /** The member whose current follow code is this one; null when no code matches. */
  memberByFollowCode(code: string): Promise<string | null>;
  delete(memberId: string): Promise<void>;
}

/** The spec 001 weight record: one row per member per local day. */
export interface WeightStore {
  upsert(memberId: string, localDay: string, weightKg: number, at: Date): Promise<void>;
  read(memberId: string, localDay: string): Promise<number | null>;
}

export type FollowStatus = 'pending' | 'accepted' | 'rejected' | 'revoked' | 'withdrawn';

export type FollowRecord = {
  id: string;
  authorId: string;
  followerId: string;
  status: FollowStatus;
  blockedAt: Date | null;
  createdAt: Date;
};

export type PostLine = {
  exerciseName: string;
  setCount: number;
  reps: number[];
};

export type PostRecord = {
  id: string;
  authorId: string;
  sessionId: string;
  localDay: string;
  routineTitle: string | null;
  lines: PostLine[];
  publishedAt: Date;
  withdrawnAt: Date | null;
};

export type CommentRecord = {
  id: string;
  postId: string;
  authorId: string;
  body: string;
  createdAt: Date;
};

export type ReactionRecord = {
  id: string;
  postId: string;
  memberId: string;
  kind: string;
  createdAt: Date;
};

export interface FeedStore {
  follow(authorId: string, followerId: string): Promise<FollowRecord | null>;
  saveFollow(follow: FollowRecord): Promise<void>;
  /** The rows where the account is the author; answering and revoking use this view. */
  followsOf(authorId: string): Promise<FollowRecord[]>;
  /** The rows where the account is author or follower; the member's list and export. */
  followsOfMember(memberId: string): Promise<FollowRecord[]>;
  post(id: string): Promise<PostRecord | null>;
  postBySession(sessionId: string): Promise<PostRecord | null>;
  postsOf(authorId: string): Promise<PostRecord[]>;
  savePost(post: PostRecord): Promise<void>;
  comments(postId: string): Promise<CommentRecord[]>;
  comment(id: string): Promise<CommentRecord | null>;
  saveComment(comment: CommentRecord): Promise<void>;
  deleteComment(id: string): Promise<void>;
  reaction(postId: string, memberId: string): Promise<ReactionRecord | null>;
  /** How many reaction rows the post has. The number is the row count. */
  reactionCount(postId: string): Promise<number>;
  saveReaction(reaction: ReactionRecord): Promise<void>;
  deleteReaction(postId: string, memberId: string): Promise<void>;
  deleteReactionsOf(postId: string): Promise<void>;
  /** Every feed row of the member: follows either way, own posts, comments, and reactions. */
  deleteMember(memberId: string): Promise<void>;
}

export type ExerciseRecord = {
  id: string;
  name: string;
  normalizedName: string;
  primaryMuscle: string | null;
  muscleConfirmed: boolean;
  conflictingMuscle: string | null;
  equipment: string | null;
  retiredAt: Date | null;
};

export interface ExerciseStore {
  listLibrary(): Promise<ExerciseRecord[]>;
  find(id: string): Promise<ExerciseRecord | null>;
  findByNormalized(normalizedName: string): Promise<ExerciseRecord | null>;
  save(exercise: ExerciseRecord): Promise<void>;
}

export type LaunchRecord = {
  launched: boolean;
  changedAt: Date;
};

export interface LaunchStore {
  read(): Promise<LaunchRecord | null>;
  write(record: LaunchRecord): Promise<void>;
}

/** One exercise of the catalog, as the screens and the plan rules read it (016/FR-001). */
export type CatalogEntry = {
  slug: string;
  name: string;
  nameEn: string;
  family: string;
  pattern: Pattern;
  primaryMuscle: Muscle;
  secondaryMuscles: string[];
  equipment: string;
  level: Level;
  movement: string;
  load: 'hands' | 'back' | 'front' | 'hips' | 'none';
  steps: string[];
  tips: string[];
  mistakes: string[];
  alternatives: string[];
};

export interface ExerciseCatalogStore {
  /** Every live catalog exercise, ordered by name. */
  catalog(): Promise<CatalogEntry[]>;
}
