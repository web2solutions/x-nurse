import type { Sequelize } from 'sequelize';
import { z } from 'zod';
import {
  accountTimeZone,
  type HealthFieldVault,
  PostgresDiaryStore,
  PostgresFoodStore,
  PostgresLaunchStore,
  PostgresMeasurementStore,
  PostgresNutritionSettingsStore,
  PostgresPreferencesStore,
  PostgresProfileStore,
  PostgresWeightStore,
  withAccount,
  type DiaryRowRecord,
} from '@x-nurse/adapters';
import {
  BackofficeFoodEditor,
  LogDiaryEntry,
  ManageFoodCatalog,
  NutritionMember,
  OperatorPermission,
  ShowPublicFood,
  diaryEntryLoggedLine,
  diaryOwnerReadAllowed,
  diaryWriteAllowed,
  localDayIn,
  measurementSavedLine,
  nutritionNutrientKey,
  type CatalogActor,
  type CatalogWriteResult,
  type Clock,
  type DiaryEntryStore,
  type EditorWriteResult,
  type Food,
  type FoodEditorPorts,
  type MeasurementPatch,
  type NutritionGoal,
  type NutritionSettingsPatch,
  type OperatorContext,
  type OperatorSignIn,
} from '@x-nurse/application';
import {
  confirmFoodFieldSchema,
  diaryEditSchema,
  diaryLogSchema,
  estimateInputSchema,
  foodDraftSchema,
  foodPatchSchema,
  measurementSaveSchema,
  profileInputSchema,
  settingsPatchSchema,
  type BodyFatResultView,
  type DiaryEntryView,
  type FoodPatchInput,
  type FoodView,
  type MeasurementSaveInput,
  type SettingsPatchInput,
  type SettingsView,
  type TargetView,
} from '@x-nurse/contracts';
import {
  addressOf, type ApiRequest, type ApiResponse,
} from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const ok = (body: unknown, status = 200): ApiResponse => ({ status, body });

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

/** Everything the nutrition routes need, wired once by the composition root. */
export type NutritionControllerDeps = {
  sequelize: Sequelize;
  clock: Clock;
  /** Seals the profile's health fields the nutrition inputs live in (decision 0012). */
  vault: HealthFieldVault;
  accountOf: (token: string) => string | null;
  operators: OperatorSignIn;
  /** The audit port of the food confirmation write (decision 0019 item 14; XNU-172). */
  saveAudit: FoodEditorPorts['saveAudit'];
  logs: { write(record: Record<string, string>): void };
};

type NutritionStores = {
  foods: PostgresFoodStore;
  diary: PostgresDiaryStore;
  settings: PostgresNutritionSettingsStore;
  measurements: PostgresMeasurementStore;
  profiles: PostgresProfileStore;
  weights: PostgresWeightStore;
  preferences: PostgresPreferencesStore;
  launch: PostgresLaunchStore;
};

type FoodNameReader = { findById(id: string): Promise<Food | null> };

/**
 * Nutrition routes (008/plan section 5): member routes under /v1/app/nutrition scoped to
 * the caller's account, operator routes under /v1/admin/nutrition behind the role gate,
 * and the public food page plus sitemap gated by the launch switch of 007. Logs name the
 * action and the record id, never a meal, a nutrient, or a measurement (008/FR-015).
 */
export default class NutritionController {
  readonly #deps: NutritionControllerDeps;

  constructor(deps: NutritionControllerDeps) {
    this.#deps = deps;
  }

  // Member routes: food search and the diary.

  async foods(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async () => {
      const found = await this.#stores().foods.search(request.query.get('q') ?? '');
      return ok({ foods: found.map(NutritionController.#food) });
    });
  }

  async diary(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const stores = this.#stores();
      const day = request.query.get('day') ?? await this.#localDay(memberId);
      const rows = await stores.diary.listRows(memberId, day);
      const entries = await NutritionController.#entries(stores.foods.memberReader(), rows);
      return ok({ localDay: day, entries });
    });
  }

  async logDiary(request: ApiRequest): Promise<ApiResponse> {
    const input = diaryLogSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      // A meal writes only to the caller's own diary; naming another member refuses
      // the write instead of creating one (008/AC-015.3).
      if (!diaryWriteAllowed(memberId, input.data.memberId ?? memberId)) {
        return fail(403, 'denied');
      }
      const stores = this.#stores();
      const day = await this.#localDay(memberId);
      let entryId = '';
      const diary: DiaryEntryStore = {
        append: async (entry) => {
          entryId = await stores.diary.appendRow(entry);
        },
        list: (member, dayKey) => stores.diary.list(member, dayKey),
      };
      const result = await new LogDiaryEntry(stores.foods.memberReader(), diary, {
        link: (catalogLink) => stores.foods.linkCatalog(catalogLink),
      }).log({
        memberId,
        localDay: day,
        foodId: input.data.foodId,
        quantity: input.data.quantity,
        unit: input.data.unit,
      });
      if (result.status === 'not_found') {
        return fail(404, 'not_found');
      }
      if (result.status === 'refused') {
        return fail(400, 'refused', [result.reason]);
      }
      this.#deps.logs.write(diaryEntryLoggedLine(entryId));
      const food = await stores.foods.memberReader().findById(result.entry.foodId);
      return ok(NutritionController.#entry({
        id: entryId,
        entry: result.entry,
        foodId: result.entry.foodId,
      }, NutritionController.#foodName(food)), 201);
    });
  }

  async editDiaryEntry(request: ApiRequest): Promise<ApiResponse> {
    const input = diaryEditSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const entryId = request.params?.id ?? '';
      if (!uuidPattern.test(entryId)) {
        return fail(404, 'not_found');
      }
      const stores = this.#stores();
      const updated = await stores.diary.updateGrams(memberId, entryId, input.data.grams);
      if (updated === null) {
        return fail(404, 'not_found');
      }
      const food = await stores.foods.memberReader().findById(updated.foodId);
      return ok(NutritionController.#entry(updated, NutritionController.#foodName(food)));
    });
  }

  async deleteDiaryEntry(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const entryId = request.params?.id ?? '';
      if (!uuidPattern.test(entryId)) {
        return fail(404, 'not_found');
      }
      const deleted = await this.#stores().diary.deleteEntry(memberId, entryId);
      return deleted ? { status: 204, body: null } : fail(404, 'not_found');
    });
  }

  /** A same-group member reads another member's diary only while the share is on. */
  async sharedDiary(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const targetId = request.params?.id ?? '';
      if (!uuidPattern.test(targetId) || !await this.#sameGroup(memberId, targetId)) {
        return fail(403, 'denied');
      }
      const prefs = await this.#stores().preferences.read(targetId);
      if (!diaryOwnerReadAllowed(prefs?.shareWithOwner ?? false)) {
        return fail(403, 'denied');
      }
      const day = request.query.get('day') ?? await this.#localDay(targetId);
      const rows = await this.#stores().diary.sharedRows(targetId, day);
      const entries = await NutritionController.#entries(
        this.#stores().foods.memberReader(),
        rows,
      );
      return ok({ localDay: day, entries });
    });
  }

  // Member routes: target, settings, profile, measurements, and body fat.

  async target(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const day = await this.#localDay(memberId);
      const computed = await this.#memberUseCase().target(memberId, day);
      const view: TargetView = {
        settings: computed.settings,
        profile: computed.profile,
        weightKg: computed.weightKg,
        weightDay: computed.weightDay,
        basalRate: computed.basalRate,
        missing: [...computed.missing],
        target: computed.target,
      };
      return ok(view);
    });
  }

  async settings(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const resolved = await this.#memberUseCase().settings(memberId);
      return ok(resolved);
    });
  }

  async updateSettings(request: ApiRequest): Promise<ApiResponse> {
    const input = settingsPatchSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const result = await this.#memberUseCase().updateSettings(
        memberId,
        NutritionController.#settingsPatch(input.data),
      );
      return result.status === 'ok'
        ? ok(result.settings)
        : fail(400, 'refused', [result.reason]);
    });
  }

  async profile(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => ok(
      await this.#memberUseCase().profile(memberId),
    ));
  }

  async updateProfile(request: ApiRequest): Promise<ApiResponse> {
    const input = profileInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => ok(
      await this.#memberUseCase().saveProfile(memberId, input.data),
    ));
  }

  async measurements(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const day = request.query.get('day') ?? await this.#localDay(memberId);
      return ok(await this.#memberUseCase().measurement(memberId, day));
    });
  }

  async saveMeasurement(request: ApiRequest): Promise<ApiResponse> {
    const input = measurementSaveSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#member(request, async (memberId) => {
      const day = await this.#localDay(memberId);
      const patch = NutritionController.#measurementPatch(input.data.values);
      const values = input.data.manualBodyFatPercent === undefined
        ? { values: patch }
        : { values: patch, manualBodyFatPercent: input.data.manualBodyFatPercent };
      const result = await this.#memberUseCase().saveMeasurement(memberId, day, values);
      if (result.status === 'refused') {
        return fail(400, 'validation_failed', [...result.fields]);
      }
      this.#deps.logs.write(measurementSavedLine(result.recordId));
      const { view } = result;
      return ok(view);
    });
  }

  async bodyFat(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const day = await this.#localDay(memberId);
      const result = await this.#memberUseCase().bodyFat(memberId, day);
      const view: { results: BodyFatResultView[] } = result;
      return ok(view);
    });
  }

  async exportData(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const stores = this.#stores();
      const diary = await stores.diary.exportRows(memberId);
      const stored = await stores.settings.read(memberId);
      const measurements = await stores.measurements.exportRows(memberId);
      return ok({
        diary: diary.map((row) => ({
          id: row.id,
          localDay: row.entry.localDay,
          foodId: row.foodId,
          grams: row.entry.grams,
          nutrients: row.entry.snapshot(),
        })),
        settings: stored === null ? null : NutritionController.#settingsView(stored),
        measurements: measurements.map((row) => ({
          localDay: row.localDay,
          values: row.values,
          manualBodyFatPercent: row.manualBodyFatPercent,
        })),
      });
    });
  }

  async deleteData(request: ApiRequest): Promise<ApiResponse> {
    return this.#member(request, async (memberId) => {
      const stores = this.#stores();
      await stores.diary.purge(memberId);
      await stores.settings.purge(memberId);
      await stores.measurements.purge(memberId);
      await stores.profiles.purge(memberId);
      return { status: 204, body: null };
    });
  }

  // Operator routes: the shared food catalog.

  async adminFoods(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async () => {
      const foods = await this.#stores().foods.listForBackoffice();
      return ok({ foods: foods.map(NutritionController.#food) });
    });
  }

  async adminCreateFood(request: ApiRequest): Promise<ApiResponse> {
    const input = foodDraftSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#catalog().create(
        NutritionController.#operatorActor(operator),
        input.data,
      );
      return NutritionController.#writeResult(result, 201);
    });
  }

  async adminEditFood(request: ApiRequest): Promise<ApiResponse> {
    const input = foodPatchSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#catalog().edit(
        NutritionController.#operatorActor(operator),
        request.params?.id ?? '',
        NutritionController.#namePatch(input.data),
      );
      return NutritionController.#writeResult(result);
    });
  }

  async adminAcceptCalories(request: ApiRequest): Promise<ApiResponse> {
    const input = z.object({ calories: z.number().min(0) }).safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#catalog().acceptCalories(
        NutritionController.#operatorActor(operator),
        request.params?.id ?? '',
        input.data.calories,
      );
      return NutritionController.#writeResult(result);
    });
  }

  async adminSetCatalogProduct(request: ApiRequest): Promise<ApiResponse> {
    const input = z.object({ productId: z.string().uuid().nullable() }).safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#catalog().setCatalogProduct(
        NutritionController.#operatorActor(operator),
        request.params?.id ?? '',
        input.data.productId,
      );
      return NutritionController.#writeResult(result);
    });
  }

  async adminRetireFood(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#catalog().retire(
        NutritionController.#operatorActor(operator),
        request.params?.id ?? '',
      );
      return NutritionController.#writeResult(result);
    });
  }

  async adminFoodProvenance(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#editor().provenance(
        NutritionController.#operatorActor(operator),
        request.params?.id ?? '',
      );
      if (result.status === 'denied') {
        return fail(403, 'role_denied');
      }
      if (result.status === 'not_found') {
        return fail(404, 'not_found');
      }
      return ok({
        fields: result.fields,
        flags: result.flags,
        estimates: result.estimates,
        servingMarkedDefault: result.servingMarkedDefault,
        origin: result.origin,
      });
    });
  }

  async adminConfirmFood(request: ApiRequest): Promise<ApiResponse> {
    const input = confirmFoodFieldSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    const field = nutritionNutrientKey(input.data.field);
    if (field === null) {
      return fail(400, 'validation_failed', ['field']);
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#editor().confirm(
        operator,
        request.params?.id ?? '',
        field,
        input.data.chosen,
      );
      return NutritionController.#writeResult(result);
    });
  }

  async adminSubmitEstimate(request: ApiRequest): Promise<ApiResponse> {
    const input = estimateInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', NutritionController.#fields(input.error.issues));
    }
    const nutrient = nutritionNutrientKey(input.data.nutrient);
    if (nutrient === null) {
      return fail(400, 'validation_failed', ['nutrient']);
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#editor().submitEstimate(
        NutritionController.#operatorActor(operator),
        request.params?.id ?? '',
        { ...input.data, nutrient },
      );
      return NutritionController.#writeResult(result);
    });
  }

  async adminAcceptEstimate(request: ApiRequest): Promise<ApiResponse> {
    const nutrient = nutritionNutrientKey(request.params?.nutrient ?? '');
    if (nutrient === null) {
      return fail(400, 'validation_failed', ['nutrient']);
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#editor().acceptEstimate(
        NutritionController.#operatorActor(operator),
        request.params?.id ?? '',
        nutrient,
      );
      return NutritionController.#writeResult(result);
    });
  }

  // Public routes: the food bank, the food page, and the sitemap entries.

  /** Every non-retired food, by name. Once launched, macros need confirmation (008/FR-014). */
  async publicFoods(request: ApiRequest): Promise<ApiResponse> {
    const { foods: store, launch } = this.#stores();
    const launched = (await launch.read())?.launched ?? false;
    const foods = await store.listPublic(request.query.get('q') ?? '', launched);
    return ok({ foods });
  }

  async publicFood(request: ApiRequest): Promise<ApiResponse> {
    const stores = this.#stores();
    const show = new ShowPublicFood(stores.foods.publicReader(), {
      isLaunched: async () => (await stores.launch.read())?.launched ?? false,
    });
    const model = await show.show(request.params?.id ?? '');
    return model.found ? ok(model) : fail(404, 'not_found');
  }

  /** The food paths the sitemap may list; empty while the launch switch is off. */
  async publicSitemap(): Promise<ApiResponse> {
    const launch = await this.#stores().launch.read();
    if (!launch?.launched) {
      return ok({ entries: [] });
    }
    const ids = await this.#stores().foods.listedFoodIds();
    return ok({ entries: ids.map((foodId) => `/alimentos/${foodId}`) });
  }

  // Wiring helpers.

  #stores(): NutritionStores {
    const { sequelize } = this.#deps;
    return {
      foods: new PostgresFoodStore(sequelize),
      diary: new PostgresDiaryStore(sequelize),
      settings: new PostgresNutritionSettingsStore(sequelize),
      measurements: new PostgresMeasurementStore(sequelize),
      profiles: new PostgresProfileStore(sequelize, this.#deps.vault, this.#deps.clock),
      weights: new PostgresWeightStore(sequelize),
      preferences: new PostgresPreferencesStore(sequelize),
      launch: new PostgresLaunchStore(sequelize),
    };
  }

  #catalog(): ManageFoodCatalog {
    return new ManageFoodCatalog(this.#stores().foods);
  }

  #editor(): BackofficeFoodEditor {
    return new BackofficeFoodEditor(this.#stores().foods, {
      saveAudit: this.#deps.saveAudit,
      clock: this.#deps.clock,
    });
  }

  #memberUseCase(): NutritionMember {
    const stores = this.#stores();
    return new NutritionMember({
      profiles: stores.profiles,
      settings: stores.settings,
      measurements: stores.measurements,
      weights: stores.weights,
    });
  }

  async #localDay(memberId: string): Promise<string> {
    const timeZone = await accountTimeZone(this.#deps.sequelize, memberId);
    return localDayIn(timeZone)(this.#deps.clock.now());
  }

  async #member(
    request: ApiRequest,
    work: (memberId: string) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const memberId = token ? this.#deps.accountOf(token) : null;
    if (!memberId) {
      return fail(401, 'session_ended');
    }
    return work(memberId);
  }

  async #operator(
    request: ApiRequest,
    work: (operator: OperatorContext) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#deps.operators.session(token) : null;
    if (!session) {
      return fail(401, 'session_ended');
    }
    // The shared food catalog is catalog work: the catalog editor and the super admin hold it
    // (008/FR-016, 003 section 6.1).
    if (!OperatorPermission.allows(session.roles, 'catalog:write')) {
      return fail(403, 'role_denied');
    }
    const origin = `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`.trim();
    return work({ operatorId: session.id, roles: session.roles, origin });
  }

  /** True when both accounts belong to one group; app_customer sees only its own group. */
  async #sameGroup(memberId: string, targetId: string): Promise<boolean> {
    if (memberId === targetId) {
      return true;
    }
    return withAccount(this.#deps.sequelize, memberId, async (transaction) => {
      const [rows] = await this.#deps.sequelize.query(
        'SELECT id FROM accounts WHERE id = :targetId',
        { replacements: { targetId }, transaction },
      );
      return (rows as { id: string }[]).length === 1;
    });
  }

  // Result and serialization helpers.

  static #writeResult(
    result: CatalogWriteResult | EditorWriteResult,
    created = 0,
  ): ApiResponse {
    switch (result.status) {
      case 'ok':
        return ok(NutritionController.#food(result.food), created || 200);
      case 'denied':
        return fail(403, 'role_denied');
      case 'not_found':
        return fail(404, 'not_found');
      default:
        return fail(400, 'refused', [result.reason]);
    }
  }

  static #operatorActor(operator: OperatorContext): CatalogActor {
    return { kind: 'operator', operatorId: operator.operatorId };
  }

  /** Drops absent keys so the optional zod fields fit the exact MeasurementPatch. */
  static #measurementPatch(input: MeasurementSaveInput['values']): MeasurementPatch {
    const patch: Record<string, number | null> = {};
    Object.entries(input).forEach(([field, value]) => {
      if (value !== undefined) {
        patch[field] = value;
      }
    });
    return patch as MeasurementPatch;
  }

  /** Drops absent keys so the optional zod fields fit the exact settings patch. */
  static #settingsPatch(input: SettingsPatchInput): NutritionSettingsPatch {
    const patch: {
      factor?: number;
      goal?: NutritionGoal;
      adjustmentKcal?: number;
      proteinRatePerKg?: number;
      fatShare?: number;
    } = {};
    if (input.factor !== undefined) {
      patch.factor = input.factor;
    }
    if (input.goal !== undefined) {
      patch.goal = input.goal;
    }
    if (input.adjustmentKcal !== undefined) {
      patch.adjustmentKcal = input.adjustmentKcal;
    }
    if (input.proteinRatePerKg !== undefined) {
      patch.proteinRatePerKg = input.proteinRatePerKg;
    }
    if (input.fatShare !== undefined) {
      patch.fatShare = input.fatShare;
    }
    return patch;
  }

  /** Drops absent keys so the optional zod fields fit the exact edit patch. */
  static #namePatch(input: FoodPatchInput): {
    namePt?: string | null;
    nameEn?: string | null;
  } {
    const patch: { namePt?: string | null; nameEn?: string | null } = {};
    if (input.namePt !== undefined) {
      patch.namePt = input.namePt;
    }
    if (input.nameEn !== undefined) {
      patch.nameEn = input.nameEn;
    }
    return patch;
  }

  static #settingsView(record: {
    factor: number;
    factorEdited: boolean;
    goal: SettingsView['goal'];
    adjustmentKcal: number;
    proteinRatePerKg: number;
    fatShare: number;
  }): SettingsView {
    return {
      factor: record.factor,
      factorEdited: record.factorEdited,
      goal: record.goal,
      adjustmentKcal: record.adjustmentKcal,
      proteinRatePerKg: record.proteinRatePerKg,
      fatShare: record.fatShare,
    };
  }

  static #food(food: Food): FoodView {
    const props = food.props();
    return {
      id: props.id,
      namePt: props.namePt,
      nameEn: props.nameEn,
      category: props.category,
      retired: props.retired,
      flags: [...props.flags],
      servingUnit: props.servingUnit,
      servingSizeGrams: props.servingSizeGrams,
      servingMarkedDefault: props.servingMarkedDefault,
      snapshotServingUnit: props.snapshotServingUnit,
      snapshotServingSizeGrams: props.snapshotServingSizeGrams,
      confirmedFields: [...props.confirmedFields],
      snapshot: props.snapshot as Record<string, number | null>,
      working: props.working as Record<string, number | null>,
    };
  }

  static #foodName(food: Food | null): string | null {
    if (food === null) {
      return null;
    }
    return food.namePt ?? food.nameEn;
  }

  static #entry(record: DiaryRowRecord, foodName: string | null): DiaryEntryView {
    return {
      id: record.id,
      foodId: record.foodId,
      foodName,
      grams: record.entry.grams,
      nutrients: record.entry.snapshot() as Record<string, number | null>,
    };
  }

  static async #entries(
    reader: FoodNameReader,
    rows: DiaryRowRecord[],
  ): Promise<DiaryEntryView[]> {
    return Promise.all(rows.map(async (row) => {
      const food = await reader.findById(row.foodId);
      return NutritionController.#entry(row, NutritionController.#foodName(food));
    }));
  }

  static #fields(issues: { path: PropertyKey[] }[]): string[] {
    return [...new Set(issues.map((issue) => issue.path.map(String).join('.')))];
  }
}
