import Food, {
  foodCategories,
  nutrientKeys,
  type FoodCategory,
  type FoodFlag,
  type NutrientKey,
  type NutrientValues,
  type ServingUnit,
  servingUnits,
} from './food';

/**
 * One row of the snapshot file (008/FR-011). The import reads a file; it
 * never connects anywhere.
 */
export type SnapshotFoodRow = {
  readonly sourceId: string;
  readonly namePt: string | null;
  readonly nameEn: string | null;
  readonly category: string;
  readonly servingUnit: string | null;
  readonly servingSizeGrams: number | null;
  readonly nutrients: Readonly<Record<string, number | null>>;
};

export type ImportedFoodDraft = {
  readonly key: string;
  readonly sourceIds: readonly string[];
  readonly namePt: string | null;
  readonly nameEn: string | null;
  readonly aliases: readonly string[];
  readonly category: FoodCategory;
  readonly flags: readonly FoodFlag[];
  readonly servingUnit: ServingUnit | null;
  readonly servingSizeGrams: number | null;
  readonly servingMarkedDefault: boolean;
  readonly snapshotServingUnit: ServingUnit | null;
  readonly snapshotServingSizeGrams: number | null;
  readonly snapshot: NutrientValues;
  readonly working: NutrientValues;
  /** Nutrients cleared on the working row because the snapshot held a negative number. */
  readonly gaps: readonly NutrientKey[];
};

export type ExistingFoodState = ImportedFoodDraft & {
  readonly confirmedFields: readonly string[];
};

export type ImportReport = {
  readonly negativeGaps: readonly { sourceId: string; nutrient: NutrientKey; value: number }[];
  readonly calorieMismatches: readonly { key: string; calories: number; macroEnergy: number }[];
  readonly unknownCategories: readonly { sourceId: string; category: string }[];
  readonly collapsedTwins: readonly { key: string; mergedSourceIds: readonly string[] }[];
  readonly nameConflicts: readonly { namePt: string | null; keys: readonly string[] }[];
};

/**
 * Values of a published table by catalog source id (015/FR-007). A field that no operator
 * confirmed takes the published value over the snapshot, so a later import keeps it.
 */
export type PublishedValues = ReadonlyMap<string, NutrientValues>;

export type ImportPlan = {
  readonly upserts: readonly ImportedFoodDraft[];
  readonly report: ImportReport;
};

type TwinClass = [SnapshotFoodRow, ...SnapshotFoodRow[]];
type Namesakes = [TwinClass, ...TwinClass[]];

type MutableReport = {
  negativeGaps: { sourceId: string; nutrient: NutrientKey; value: number }[];
  calorieMismatches: { key: string; calories: number; macroEnergy: number }[];
  unknownCategories: { sourceId: string; category: string }[];
  collapsedTwins: { key: string; mergedSourceIds: readonly string[] }[];
  nameConflicts: { namePt: string | null; keys: readonly string[] }[];
};

const existingConfirmed = (
  existing: readonly ExistingFoodState[],
  key: string,
): readonly string[] => existing.find((food) => food.key === key)?.confirmedFields ?? [];

/**
 * The food import of 008/FR-011 (T-020). A pure planner: it upserts by the
 * source row id, collapses only exact twins, flags instead of dropping, keeps
 * the original snapshot, and never replaces a value an operator confirmed.
 * It calls no model and no outside service.
 */
export default class FoodImporter {
  /** Name comparison for the twin check: case, whitespace, and hyphens (008/FR-011). */
  static normalizeName(name: string): string {
    return name.trim().toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ');
  }

  static plan(
    rows: readonly SnapshotFoodRow[],
    existing: readonly ExistingFoodState[],
    published: PublishedValues = new Map(),
  ): ImportPlan {
    const report: MutableReport = {
      negativeGaps: [],
      calorieMismatches: [],
      unknownCategories: [],
      collapsedTwins: [],
      nameConflicts: [],
    };
    rows.forEach((rowData) => Food.assertNutrients(rowData.nutrients));
    const bySourceId = new Map<string, ExistingFoodState>();
    existing.forEach((food) => {
      food.sourceIds.forEach((sourceId) => bySourceId.set(sourceId, food));
    });
    const matched = new Map<ExistingFoodState, SnapshotFoodRow[]>();
    const unmatched: SnapshotFoodRow[] = [];
    rows.forEach((row) => {
      const owner = bySourceId.get(row.sourceId);
      if (owner) {
        matched.set(owner, [...(matched.get(owner) ?? []), row]);
      } else {
        unmatched.push(row);
      }
    });
    const refreshed = [...matched].flatMap(([owner, members]) => (
      FoodImporter.refreshMembers(owner, members, report, published)
    ));
    const created = FoodImporter.createFromUnmatched(unmatched, report, published);
    const upserts = [...refreshed, ...created].map((draft) => FoodImporter.withPublished(
      draft,
      published,
      new Set(existingConfirmed(existing, draft.key)),
    ));
    return { upserts, report };
  }

  /** Published values win over the snapshot, except on confirmed fields (015/FR-007). */
  private static withPublished(
    draft: ImportedFoodDraft,
    published: PublishedValues,
    confirmed: ReadonlySet<string>,
  ): ImportedFoodDraft {
    const values: Partial<Record<NutrientKey, number | null>> = {};
    draft.sourceIds.forEach((sourceId) => {
      Object.entries(published.get(sourceId) ?? {}).forEach(([key, value]) => {
        if (!confirmed.has(key) && values[key as NutrientKey] == null) {
          values[key as NutrientKey] = value;
        }
      });
    });
    if (Object.keys(values).length === 0) {
      return draft;
    }
    return {
      ...draft,
      working: { ...draft.working, ...values },
      gaps: draft.gaps.filter((key) => !(key in values)),
    };
  }

  /** Recheck a previously collapsed identity once, even on a partial snapshot (008/FR-011). */
  private static refreshMembers(
    food: ExistingFoodState,
    rows: readonly SnapshotFoodRow[],
    report: MutableReport,
    published: PublishedValues,
  ): ImportedFoodDraft[] {
    if (food.sourceIds.length === 1) {
      return [FoodImporter.refresh(rows[0]!, food, report)];
    }
    const incoming = new Map(rows.map((row) => [row.sourceId, row]));
    const names = [food.nameEn, ...food.aliases].filter((name): name is string => (
      name !== null && !rows.some((row) => row.nameEn === name)
    ));
    // A shared snapshot belongs to the old primary. An omitted sibling matched
    // the accepted numbers, not necessarily that raw snapshot. Operator edits
    // stay with the original identity, and unresolved gaps keep their raw value.
    const comparable = { ...food.working };
    // A confirmation can mask the very correction that made these rows twins.
    // Reconstruct the catalog value without copying the editor's value to a sibling.
    const beforeConfirmation = food.confirmedFields.length === 0 ? food.snapshot
      : FoodImporter.withPublished(
        { ...food, working: food.snapshot },
        published,
        new Set(),
      ).working;
    nutrientKeys.forEach((key) => {
      if (food.confirmedFields.includes(key)) {
        comparable[key] = beforeConfirmation[key] ?? null;
      } else if (food.gaps.includes(key) && food.working[key] == null) {
        comparable[key] = food.snapshot[key] ?? null;
      }
    });
    const members = [...food.sourceIds].sort().map((sourceId) => {
      const row = incoming.get(sourceId);
      if (row) return row;
      // Retain the raw snapshot under this source's own corrections. Without
      // one, the accepted number was already the sibling's own value.
      const nutrients = { ...comparable };
      const corrections = published.get(sourceId);
      if (corrections) {
        nutrientKeys.forEach((key) => {
          if (key in corrections) nutrients[key] = food.snapshot[key] ?? null;
        });
      }
      return {
        sourceId,
        namePt: food.namePt,
        nameEn: names.shift() ?? food.nameEn,
        category: food.category,
        servingUnit: food.snapshotServingUnit,
        servingSizeGrams: food.snapshotServingSizeGrams,
        nutrients,
      };
    });
    const corrected = (row: SnapshotFoodRow) => ({
      ...row.nutrients, ...published.get(row.sourceId),
    });
    // Keep the ID and confirmations with the unchanged group. Prefer the
    // existing English name and then the stable source order on a tie.
    const priority = (row: SnapshotFoodRow) => {
      const unchanged = FoodImporter.normalizeName(row.namePt ?? '')
        === FoodImporter.normalizeName(food.namePt ?? '')
        && FoodImporter.sameNutrients(corrected(row), comparable);
      return (unchanged ? 2 : 0) + Number(row.nameEn === food.nameEn);
    };
    members.sort((a, b) => priority(b) - priority(a));
    const groups = FoodImporter.partition(members, corrected);
    const primary = groups[0]![0];
    const detached = groups.flat().slice(1);
    const otherNames = new Set(detached.flat().map((row) => row.nameEn));
    const kept = [food.nameEn, ...food.aliases].filter((name): name is string => (
      name !== null && name !== primary[0].nameEn && !otherNames.has(name)
    ));
    // The existing draft must release the detached IDs before their inserts.
    // A source ID can itself be the retained UUID, so a split always gets a new key.
    const refreshed = FoodImporter.refresh(primary[0], food, report);
    const flags = new Set(refreshed.flags);
    if (groups[0]!.length > 1) flags.add('duplicate-name');
    return groups.flatMap((group) => {
      const keys = group.map((twin) => (twin === primary ? food.key : `split:${twin[0].sourceId}`));
      FoodImporter.recordClasses(group, keys, report);
      return group.map((twin, index) => (twin === primary ? {
        ...refreshed,
        flags: [...flags],
        sourceIds: primary.map((row) => row.sourceId).sort(),
        aliases: FoodImporter.aliasesOf(primary, kept),
      } : {
        ...FoodImporter.createFood(twin, group.length > 1, report),
        key: keys[index]!,
      }));
    });
  }

  private static refresh(
    rowData: SnapshotFoodRow,
    food: ExistingFoodState,
    report: MutableReport,
  ): ImportedFoodDraft {
    const confirmed = new Set(food.confirmedFields);
    const snapshot: Record<string, number | null> = { ...rowData.nutrients };
    const working: Record<string, number | null> = {};
    const gaps: NutrientKey[] = [];
    nutrientKeys.forEach((key) => {
      if (confirmed.has(key)) {
        working[key] = food.working[key] ?? null;
        return;
      }
      const raw = rowData.nutrients[key] ?? null;
      if (raw !== null && raw < 0) {
        working[key] = null;
        gaps.push(key);
        report.negativeGaps.push({ sourceId: rowData.sourceId, nutrient: key, value: raw });
        return;
      }
      working[key] = raw;
    });
    const category = FoodImporter.categoryOf(rowData, report);
    const flags = new Set<FoodFlag>(
      food.flags.filter((flag) => flag !== 'calorie-mismatch' && flag !== 'unknown-category'),
    );
    if (category !== rowData.category) {
      flags.add('unknown-category');
    }
    if (FoodImporter.calorieMismatch(rowData.nutrients)) {
      flags.add('calorie-mismatch');
      report.calorieMismatches.push({
        key: food.key,
        calories: rowData.nutrients.calories ?? 0,
        macroEnergy: FoodImporter.macroEnergy(rowData.nutrients),
      });
    }
    const serving = confirmed.has('serving')
      ? {
        servingUnit: food.servingUnit,
        servingSizeGrams: food.servingSizeGrams,
        servingMarkedDefault: food.servingMarkedDefault,
      }
      : FoodImporter.servingOf(rowData);
    return {
      key: food.key,
      sourceIds: food.sourceIds,
      namePt: rowData.namePt,
      nameEn: rowData.nameEn,
      aliases: FoodImporter.aliasesOf([rowData], food.aliases),
      category,
      flags: [...flags],
      ...serving,
      snapshotServingUnit: FoodImporter.servingUnitOf(rowData.servingUnit),
      snapshotServingSizeGrams: rowData.servingSizeGrams,
      snapshot,
      working,
      gaps,
    };
  }

  private static createFromUnmatched(
    rows: readonly SnapshotFoodRow[],
    report: MutableReport,
    published: PublishedValues,
  ): ImportedFoodDraft[] {
    // A source ID selects the primary name, independent of file order.
    const ordered = [...rows].sort((a, b) => a.sourceId.localeCompare(b.sourceId, 'en'));
    const groups = FoodImporter.partition(ordered, (row) => ({
      ...row.nutrients, ...published.get(row.sourceId),
    }));
    return groups.flatMap((group) => {
      FoodImporter.recordClasses(group, group.map((twin) => twin[0].sourceId), report);
      return group.map((twin) => FoodImporter.createFood(twin, group.length > 1, report));
    });
  }

  private static recordClasses(
    group: Namesakes,
    keys: string[],
    report: MutableReport,
  ): void {
    if (group.length > 1) report.nameConflicts.push({ namePt: group[0][0].namePt, keys });
    group.forEach((twin, index) => {
      if (twin.length > 1) {
        report.collapsedTwins.push({
          key: keys[index]!,
          mergedSourceIds: twin.map((row) => row.sourceId),
        });
      }
    });
  }

  /** Group each normalized name by the nutrient values accepted for each source. */
  private static partition(
    rows: readonly SnapshotFoodRow[],
    corrected: (row: SnapshotFoodRow) => NutrientValues,
  ): Namesakes[] {
    const groups = new Map<string, Namesakes>();
    rows.forEach((row) => {
      const name = row.namePt === null ? `·${row.sourceId}` : FoodImporter.normalizeName(row.namePt);
      const classes = groups.get(name);
      if (!classes) {
        groups.set(name, [[row]]);
        return;
      }
      const twin = classes.find(([first]) => (
        FoodImporter.sameNutrients(corrected(first), corrected(row))
      ));
      if (twin) twin.push(row);
      else classes.push([row]);
    });
    return [...groups.values()];
  }

  private static createFood(
    twin: readonly SnapshotFoodRow[],
    flagged: boolean,
    report: MutableReport,
  ): ImportedFoodDraft {
    const first = twin[0] as SnapshotFoodRow;
    const snapshot: Record<string, number | null> = { ...first.nutrients };
    const working: Record<string, number | null> = {};
    const gaps: NutrientKey[] = [];
    nutrientKeys.forEach((key) => {
      const raw = first.nutrients[key] ?? null;
      if (raw !== null && raw < 0) {
        working[key] = null;
        gaps.push(key);
        report.negativeGaps.push({ sourceId: first.sourceId, nutrient: key, value: raw });
        return;
      }
      if (first.nutrients[key] !== undefined) {
        working[key] = raw;
      }
    });
    const category = FoodImporter.categoryOf(first, report);
    const flags = new Set<FoodFlag>();
    if (flagged) {
      flags.add('duplicate-name');
    }
    if (category !== first.category) {
      flags.add('unknown-category');
    }
    if (FoodImporter.calorieMismatch(first.nutrients)) {
      flags.add('calorie-mismatch');
      report.calorieMismatches.push({
        key: first.sourceId,
        calories: first.nutrients.calories ?? 0,
        macroEnergy: FoodImporter.macroEnergy(first.nutrients),
      });
    }
    return {
      key: first.sourceId,
      sourceIds: twin.map((rowData) => rowData.sourceId),
      namePt: first.namePt,
      nameEn: first.nameEn,
      aliases: FoodImporter.aliasesOf(twin, []),
      category,
      flags: [...flags],
      ...FoodImporter.servingOf(first),
      snapshotServingUnit: FoodImporter.servingUnitOf(first.servingUnit),
      snapshotServingSizeGrams: first.servingSizeGrams,
      snapshot,
      working,
      gaps,
    };
  }

  private static categoryOf(rowData: SnapshotFoodRow, report: MutableReport): FoodCategory {
    if ((foodCategories as readonly string[]).includes(rowData.category)) {
      return rowData.category as FoodCategory;
    }
    report.unknownCategories.push({ sourceId: rowData.sourceId, category: rowData.category });
    return 'Outros';
  }

  /** Empty serving becomes working g/100 marked default; the snapshot stays empty (008/FR-011). */
  private static servingOf(rowData: SnapshotFoodRow): {
    servingUnit: ServingUnit | null;
    servingSizeGrams: number | null;
    servingMarkedDefault: boolean;
  } {
    if (rowData.servingUnit === null && rowData.servingSizeGrams === null) {
      return { servingUnit: 'g', servingSizeGrams: 100, servingMarkedDefault: true };
    }
    return {
      servingUnit: FoodImporter.servingUnitOf(rowData.servingUnit),
      servingSizeGrams: rowData.servingSizeGrams,
      servingMarkedDefault: false,
    };
  }

  private static servingUnitOf(unit: string | null): ServingUnit | null {
    return (servingUnits as readonly string[]).includes(unit ?? '') ? (unit as ServingUnit) : null;
  }

  private static aliasesOf(rows: readonly SnapshotFoodRow[], kept: readonly string[]): string[] {
    const aliases = [...kept];
    const primary = rows[0]?.nameEn ?? null;
    rows.slice(1).forEach((rowData) => {
      const { nameEn } = rowData;
      if (nameEn !== null && nameEn !== primary && !aliases.includes(nameEn)) {
        aliases.push(nameEn);
      }
    });
    return aliases;
  }

  private static sameNutrients(
    left: Readonly<Record<string, number | null>>,
    right: Readonly<Record<string, number | null>>,
  ): boolean {
    return nutrientKeys.every((key) => (left[key] ?? null) === (right[key] ?? null));
  }

  private static macroEnergy(nutrients: Readonly<Record<string, number | null>>): number {
    return 4 * (nutrients.protein ?? 0)
      + 4 * (nutrients.carbohydrate ?? 0)
      + 9 * (nutrients.fat ?? 0);
  }

  /** Public view of the calorie check, reused by the estimate gate of 008/FR-012. */
  static failsCalorieCheck(nutrients: Readonly<Record<string, number | null>>): boolean {
    return FoodImporter.calorieMismatch(nutrients);
  }

  /** The calorie check of 008/FR-011: flagged, imported, never dropped. */
  private static calorieMismatch(nutrients: Readonly<Record<string, number | null>>): boolean {
    const calories = nutrients.calories ?? null;
    if (calories === null) {
      return false;
    }
    const energy = FoodImporter.macroEnergy(nutrients);
    if (calories === 0) {
      return energy > 30;
    }
    const difference = Math.abs(calories - energy);
    return difference > 30 && difference > 0.2 * energy;
  }
}
