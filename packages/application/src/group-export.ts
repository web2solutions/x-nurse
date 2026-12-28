import type { Clock, IdSource, TokenCodec } from './ports';

export type GroupExportFile = {
  id: string;
  kind: string;
  contentType: string;
  bytesBase64: string;
};

export type GroupExportRecords = {
  group: Record<string, unknown>[];
  inventoryItems: Record<string, unknown>[];
  usageLogs: Record<string, unknown>[];
  protocols: Record<string, unknown>[];
  scheduledDoses: Record<string, unknown>[];
  doseAdjustments: Record<string, unknown>[];
  purchaseOrders: Record<string, unknown>[];
  purchaseOrderItems: Record<string, unknown>[];
  labResults: Record<string, unknown>[];
  labResultValues: Record<string, unknown>[];
  memberWeights: Record<string, unknown>[];
  progressPhotos: Record<string, unknown>[];
  profiles: Record<string, unknown>[];
  routines: Record<string, unknown>[];
  routineDays: Record<string, unknown>[];
  routineExercises: Record<string, unknown>[];
  trainingSessions: Record<string, unknown>[];
  trainingSets: Record<string, unknown>[];
  trainingPreferences: Record<string, unknown>[];
  weightRecords: Record<string, unknown>[];
  follows: Record<string, unknown>[];
  sessionPosts: Record<string, unknown>[];
  sessionComments: Record<string, unknown>[];
  sessionReactions: Record<string, unknown>[];
  diaryEntries: Record<string, unknown>[];
  nutritionSettings: Record<string, unknown>[];
  measurements: Record<string, unknown>[];
  ownFoods: Record<string, unknown>[];
  favoriteFoods: Record<string, unknown>[];
  avoidedFoods: Record<string, unknown>[];
  homeFoods: Record<string, unknown>[];
  memberMeasures: Record<string, unknown>[];
  savedMeals: Record<string, unknown>[];
  savedMealItems: Record<string, unknown>[];
  savedMealDiets: Record<string, unknown>[];
  waterEntries: Record<string, unknown>[];
  nutritionGoals: Record<string, unknown>[];
  recordedTargets: Record<string, unknown>[];
  nutritionAssessments: Record<string, unknown>[];
  planItems: Record<string, unknown>[];
  plannedDishes: Record<string, unknown>[];
  planOutcomes: Record<string, unknown>[];
  shoppingTicks: Record<string, unknown>[];
  dayCheckIns: Record<string, unknown>[];
  nutritionReminders: Record<string, unknown>[];
  timelineMarks: Record<string, unknown>[];
  memberDietChoices: Record<string, unknown>[];
  prescriptionSuggestions: Record<string, unknown>[];
  prescriptionAcceptances: Record<string, unknown>[];
  nutritionGrants: Record<string, unknown>[];
  nutritionGrantReads: Record<string, unknown>[];
  routineActivations: Record<string, unknown>[];
  routineWindows: Record<string, unknown>[];
  injectionSites: Record<string, unknown>[];
  injectionGroups: Record<string, unknown>[];
  coachAccounts: Record<string, unknown>[];
  coachLinks: Record<string, unknown>[];
  mealPhotoAccess: Record<string, unknown>[];
  memberPosts: Record<string, unknown>[];
  cycleEstimates: Record<string, unknown>[];
};

export type GroupExportPayload = {
  groupId: string;
  exportedAt: string;
  members: { id: string; name: string; role: string }[];
  files: GroupExportFile[];
  records: GroupExportRecords;
};

export type GroupExportRecord = {
  id: string;
  groupId: string;
  accountId: string;
  tokenHash: string;
  payload: GroupExportPayload;
  expiresAt: Date;
  usedAt: Date | null;
};

export interface GroupExportStore {
  save(record: GroupExportRecord): Promise<void>;
  consume(
    tokenHash: string,
    now: Date,
    groupId: string,
    accountId: string,
  ): Promise<GroupExportRecord | null>;
  members(groupId: string): Promise<{ id: string; name: string; role: string }[]>;
  files(groupId: string): Promise<GroupExportFile[]>;
  records(accountId: string, groupId: string): Promise<GroupExportRecords>;
  audit(accountId: string, groupId: string, exportId: string, at: Date): Promise<void>;
}

const exportMs = 10 * 60 * 1000;

/**
 * Group data export of 002/FR-031 and 001/FR-049: JSON of the group's stored records plus
 * stored files, a short-lived single-use link, and an audit row. Re-authentication happens
 * before this use case is called.
 */
export default class GroupExport {
  readonly #store: GroupExportStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #tokens: TokenCodec;

  constructor(store: GroupExportStore, clock: Clock, ids: IdSource, tokens: TokenCodec) {
    this.#store = store;
    this.#clock = clock;
    this.#ids = ids;
    this.#tokens = tokens;
  }

  async request(accountId: string, groupId: string): Promise<{ token: string; expiresAt: Date }> {
    const now = this.#clock.now();
    const token = this.#tokens.newToken();
    const id = this.#ids.next();
    const payload: GroupExportPayload = {
      groupId,
      exportedAt: now.toISOString(),
      members: await this.#store.members(groupId),
      files: await this.#store.files(groupId),
      records: await this.#store.records(accountId, groupId),
    };
    const expiresAt = new Date(now.getTime() + exportMs);
    await this.#store.save({
      id,
      groupId,
      accountId,
      tokenHash: this.#tokens.hash(token),
      payload,
      expiresAt,
      usedAt: null,
    });
    await this.#store.audit(accountId, groupId, id, now);
    return { token, expiresAt };
  }

  async download(
    token: string,
    groupId: string,
    accountId: string,
  ): Promise<GroupExportPayload | null> {
    if (token.length === 0 || token.length > 256) {
      return null;
    }
    const record = await this.#store.consume(
      this.#tokens.hash(token),
      this.#clock.now(),
      groupId,
      accountId,
    );
    return record?.payload ?? null;
  }
}
