import { randomUUID } from 'node:crypto';
import type { Sequelize, Transaction } from 'sequelize';
import type {
  GroupExportFile, GroupExportPayload, GroupExportRecord, GroupExportRecords, GroupExportStore,
} from '@x-nurse/application';
import { withAccount, withGroup } from './group-access';
import HealthFieldVault from './health-field-vault';
import PostgresFileStore from './postgres-file-store';
import SuggestionBodyCodec from './suggestion-body-codec';

type Row = Record<string, unknown>;

/** Group export rows and the group snapshot of 002/FR-031. Payload is sealed at rest. */
export default class PostgresGroupExportStore implements GroupExportStore {
  readonly #sequelize: Sequelize;

  readonly #files: PostgresFileStore;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, files: PostgresFileStore, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#files = files;
    this.#vault = vault;
  }

  async save(record: GroupExportRecord): Promise<void> {
    await withGroup(this.#sequelize, record.groupId, async (transaction) => {
      await this.#query(
        transaction,
        `DELETE FROM group_exports
          WHERE group_id = :groupId
            AND (used_at IS NOT NULL OR expires_at <= :now)`,
        { groupId: record.groupId, now: new Date() },
      );
      await this.#query(
        transaction,
        `INSERT INTO group_exports
           (id, group_id, account_id, token_hash, payload, expires_at)
         VALUES (:id, :groupId, :accountId, :tokenHash, :payload::jsonb, :expiresAt)`,
        {
          id: record.id,
          groupId: record.groupId,
          accountId: record.accountId,
          tokenHash: record.tokenHash,
          payload: JSON.stringify(this.#vault.seal(JSON.stringify(record.payload))),
          expiresAt: record.expiresAt,
        },
      );
    });
  }

  async consume(
    tokenHash: string,
    now: Date,
    groupId: string,
    accountId: string,
  ): Promise<GroupExportRecord | null> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      await this.#sequelize.query(
        'SELECT set_config(\'app.export_token\', :tokenHash, true)',
        { replacements: { tokenHash }, transaction },
      );
      const rows = await this.#query(
        transaction,
        `SELECT id, group_id, account_id, token_hash, payload, expires_at, used_at
           FROM group_exports
          WHERE token_hash = :tokenHash
            AND group_id = :groupId
            AND account_id = :accountId
            AND used_at IS NULL
            AND expires_at > :now
          FOR UPDATE`,
        {
          tokenHash, groupId, accountId, now,
        },
      ) as {
        id: string;
        group_id: string;
        account_id: string;
        token_hash: string;
        payload: unknown;
        expires_at: Date;
        used_at: Date | null;
      }[];
      const row = rows[0];
      if (!row) {
        return null;
      }
      await this.#query(
        transaction,
        `UPDATE group_exports
            SET used_at = :now,
                payload = :empty::jsonb
          WHERE id = :id`,
        {
          id: row.id,
          now,
          empty: JSON.stringify(this.#vault.seal('{}')),
        },
      );
      return {
        id: row.id,
        groupId: row.group_id,
        accountId: row.account_id,
        tokenHash: row.token_hash,
        payload: this.#openPayload(row.payload),
        expiresAt: new Date(row.expires_at),
        usedAt: now,
      };
    });
  }

  async members(groupId: string): Promise<{ id: string; name: string; role: string }[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT id, name, role FROM members WHERE group_id = :groupId ORDER BY name',
      { groupId },
    )) as { id: string; name: string; role: string }[];
    return rows;
  }

  async files(groupId: string): Promise<GroupExportFile[]> {
    const files = await this.#files.listFiles(groupId);
    return files.map((file) => ({
      id: file.id,
      kind: file.kind,
      contentType: file.contentType,
      bytesBase64: file.bytes.toString('base64'),
    }));
  }

  async records(accountId: string, groupId: string): Promise<GroupExportRecords> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const group = await this.#rows(
        transaction,
        'SELECT id, name, time_zone, confirmation_mode FROM groups WHERE id = :groupId',
        { groupId },
      );
      const inventoryItems = await this.#rows(
        transaction,
        'SELECT * FROM inventory_items WHERE group_id = :groupId ORDER BY created_at',
        { groupId },
      );
      const usageLogs = await this.#rows(
        transaction,
        'SELECT * FROM usage_logs WHERE group_id = :groupId ORDER BY occurred_at',
        { groupId },
      );
      const protocols = (await this.#rows(
        transaction,
        'SELECT * FROM protocols WHERE group_id = :groupId ORDER BY created_at',
        { groupId },
      )).map((row) => this.#openField(row, 'notes'));
      const scheduledDoses = (await this.#rows(
        transaction,
        'SELECT * FROM scheduled_doses WHERE group_id = :groupId ORDER BY due_on, due_time',
        { groupId },
      )).map((row) => this.#openField(row, 'note'));
      const doseAdjustments = (await this.#rows(
        transaction,
        'SELECT * FROM dose_adjustments WHERE group_id = :groupId ORDER BY effective_on',
        { groupId },
      )).map((row) => this.#openField(row, 'note'));
      const purchaseOrders = await this.#rows(
        transaction,
        'SELECT * FROM purchase_orders WHERE group_id = :groupId ORDER BY ordered_on',
        { groupId },
      );
      const purchaseOrderItems = await this.#rows(
        transaction,
        'SELECT * FROM purchase_order_items WHERE group_id = :groupId ORDER BY id',
        { groupId },
      );
      const labResults = await this.#rows(
        transaction,
        'SELECT * FROM lab_results WHERE group_id = :groupId ORDER BY collected_on',
        { groupId },
      );
      const labResultValues = (await this.#rows(
        transaction,
        'SELECT * FROM lab_result_values WHERE group_id = :groupId ORDER BY result_id, position',
        { groupId },
      )).map((row) => this.#openField(row, 'value'));
      const memberWeights = (await this.#rows(
        transaction,
        'SELECT * FROM member_weights WHERE group_id = :groupId ORDER BY local_day',
        { groupId },
      )).map((row) => this.#openField(row, 'note'));
      const progressPhotos = (await this.#rows(
        transaction,
        `SELECT id, group_id, member_id, local_day, angle, file_id, note
           FROM progress_photos WHERE group_id = :groupId ORDER BY local_day`,
        { groupId },
      )).map((row) => this.#openField(row, 'note'));
      const profiles = (await this.#rows(
        transaction,
        'SELECT member_id, group_id, sealed, updated_at FROM profiles WHERE group_id = :groupId',
        { groupId },
      )).map((row) => {
        const { sealed } = row;
        if (typeof sealed !== 'string' || sealed === '') {
          return row;
        }
        return { ...row, sealed: undefined, profile: JSON.parse(this.#vault.open(sealed)) };
      });
      const routines = await this.#rows(
        transaction,
        'SELECT * FROM routines WHERE account_id = :accountId ORDER BY created_at',
        { accountId },
      );
      const routineDays = await this.#rows(
        transaction,
        `SELECT d.* FROM routine_days d
           JOIN routines r ON r.id = d.routine_id
          WHERE r.account_id = :accountId
          ORDER BY d.routine_id, d.position`,
        { accountId },
      );
      const routineExercises = await this.#rows(
        transaction,
        `SELECT e.* FROM routine_exercises e
           JOIN routine_days d ON d.id = e.day_id
           JOIN routines r ON r.id = d.routine_id
          WHERE r.account_id = :accountId
          ORDER BY e.day_id, e.position`,
        { accountId },
      );
      const trainingSessions = await this.#rows(
        transaction,
        'SELECT * FROM training_sessions WHERE account_id = :accountId ORDER BY local_day',
        { accountId },
      );
      const trainingSets = await this.#rows(
        transaction,
        `SELECT s.* FROM training_sets s
           JOIN training_sessions t ON t.id = s.session_id
          WHERE t.account_id = :accountId
          ORDER BY s.session_id, s.position`,
        { accountId },
      );
      const trainingPreferences = await this.#rows(
        transaction,
        'SELECT * FROM training_preferences WHERE account_id = :accountId',
        { accountId },
      );
      const weightRecords = await this.#rows(
        transaction,
        'SELECT * FROM weight_records WHERE account_id = :accountId ORDER BY local_day',
        { accountId },
      );
      const follows = await this.#rows(
        transaction,
        `SELECT * FROM follows
          WHERE author_id = :accountId OR follower_id = :accountId
          ORDER BY created_at`,
        { accountId },
      );
      const sessionPosts = await this.#rows(
        transaction,
        'SELECT * FROM session_posts WHERE author_id = :accountId ORDER BY published_at',
        { accountId },
      );
      const sessionComments = await this.#rows(
        transaction,
        'SELECT * FROM session_comments WHERE author_id = :accountId ORDER BY created_at',
        { accountId },
      );
      const sessionReactions = await this.#rows(
        transaction,
        'SELECT * FROM session_reactions WHERE member_id = :accountId ORDER BY created_at',
        { accountId },
      );
      const diaryEntries = await this.#rows(
        transaction,
        'SELECT * FROM diary_entries WHERE account_id = :accountId ORDER BY local_day',
        { accountId },
      );
      const nutritionSettings = await this.#rows(
        transaction,
        'SELECT * FROM nutrition_settings WHERE account_id = :accountId',
        { accountId },
      );
      const measurements = await this.#rows(
        transaction,
        'SELECT * FROM measurements WHERE account_id = :accountId ORDER BY local_day',
        { accountId },
      );
      const ownFoods = await this.#rows(
        transaction,
        'SELECT * FROM own_foods WHERE account_id = :accountId ORDER BY name',
        { accountId },
      );
      const favoriteFoods = await this.#rows(
        transaction,
        'SELECT * FROM favorite_foods WHERE account_id = :accountId ORDER BY created_at',
        { accountId },
      );
      const avoidedFoods = await this.#rows(
        transaction,
        'SELECT * FROM avoided_foods WHERE account_id = :accountId ORDER BY created_at',
        { accountId },
      );
      const homeFoods = await this.#rows(
        transaction,
        'SELECT * FROM home_foods WHERE account_id = :accountId ORDER BY created_at',
        { accountId },
      );
      const memberMeasures = await this.#rows(
        transaction,
        'SELECT * FROM member_measures WHERE account_id = :accountId ORDER BY created_at',
        { accountId },
      );
      const savedMeals = await this.#rows(
        transaction,
        'SELECT * FROM saved_meals WHERE account_id = :accountId ORDER BY name',
        { accountId },
      );
      const savedMealItems = await this.#rows(
        transaction,
        'SELECT * FROM saved_meal_items WHERE account_id = :accountId ORDER BY saved_meal_id, position',
        { accountId },
      );
      const savedMealDiets = await this.#rows(
        transaction,
        'SELECT * FROM saved_meal_diets WHERE account_id = :accountId ORDER BY saved_meal_id',
        { accountId },
      );
      const waterEntries = await this.#rows(
        transaction,
        'SELECT * FROM water_entries WHERE account_id = :accountId ORDER BY local_day, created_at',
        { accountId },
      );
      const nutritionGoals = await this.#rows(
        transaction,
        'SELECT * FROM nutrition_goals WHERE account_id = :accountId',
        { accountId },
      );
      const recordedTargets = await this.#rows(
        transaction,
        'SELECT * FROM recorded_targets WHERE account_id = :accountId ORDER BY effective_day',
        { accountId },
      );
      const nutritionAssessments = (await this.#rows(
        transaction,
        'SELECT * FROM nutrition_assessments WHERE account_id = :accountId',
        { accountId },
      )).map((row) => this.#openSealed(row, 'answers_sealed', 'answers'));
      const planItems = await this.#rows(
        transaction,
        'SELECT * FROM plan_items WHERE account_id = :accountId ORDER BY local_day, meal_slot, position',
        { accountId },
      );
      const plannedDishes = await this.#rows(
        transaction,
        'SELECT * FROM planned_dishes WHERE account_id = :accountId ORDER BY local_day, meal_slot',
        { accountId },
      );
      const planOutcomes = await this.#rows(
        transaction,
        'SELECT * FROM plan_outcomes WHERE account_id = :accountId ORDER BY local_day, meal_slot',
        { accountId },
      );
      const shoppingTicks = await this.#rows(
        transaction,
        'SELECT * FROM shopping_ticks WHERE account_id = :accountId ORDER BY week_start, food_key',
        { accountId },
      );
      const dayCheckIns = (await this.#rows(
        transaction,
        'SELECT * FROM day_check_ins WHERE account_id = :accountId ORDER BY local_day',
        { accountId },
      )).map((row) => this.#openSealed(row, 'answers_sealed', 'answers'));
      const nutritionReminders = await this.#rows(
        transaction,
        'SELECT * FROM nutrition_reminders WHERE account_id = :accountId',
        { accountId },
      );
      const timelineMarks = (await this.#rows(
        transaction,
        'SELECT * FROM timeline_marks WHERE account_id = :accountId ORDER BY local_day, created_at',
        { accountId },
      )).map((row) => this.#openText(row, 'text_sealed', 'text'));
      const memberDietChoices = await this.#rows(
        transaction,
        'SELECT * FROM member_diet_choices WHERE account_id = :accountId',
        { accountId },
      );
      const prescriptionSuggestions = (await this.#rows(
        transaction,
        `SELECT * FROM prescription_suggestions
          WHERE member_account_id = :accountId ORDER BY created_at`,
        { accountId },
      )).map((row) => {
        const opened: Row = { ...row, body: new SuggestionBodyCodec(this.#vault).open(row) };
        delete opened.body_sealed;
        return opened;
      });
      const prescriptionAcceptances = await this.#rows(
        transaction,
        'SELECT * FROM prescription_acceptances WHERE account_id = :accountId',
        { accountId },
      );
      const nutritionGrants = (await this.#rows(
        transaction,
        'SELECT * FROM nutrition_grants WHERE account_id = :accountId ORDER BY created_at',
        { accountId },
      )).map((row) => {
        const safe = { ...row };
        delete safe.token_hash;
        return safe;
      });
      const nutritionGrantReads = await this.#rows(
        transaction,
        'SELECT * FROM nutrition_grant_reads WHERE account_id = :accountId ORDER BY read_at',
        { accountId },
      );
      const routineActivations = await this.#rows(
        transaction,
        `SELECT * FROM routine_activations
          WHERE account_id = :accountId ORDER BY started_at`,
        { accountId },
      );
      const routineWindows = await this.#rows(
        transaction,
        `SELECT * FROM routine_windows
          WHERE group_id = :groupId ORDER BY member_id NULLS FIRST, position`,
        { groupId },
      );
      const injectionSites = await this.#rows(
        transaction,
        `SELECT s.* FROM injection_sites s
           JOIN members m ON m.id = s.member_id
          WHERE m.group_id = :groupId
          ORDER BY s.member_id, s.position`,
        { groupId },
      );
      const injectionGroups = (await this.#rows(
        transaction,
        'SELECT * FROM injection_groups WHERE group_id = :groupId ORDER BY occurred_at',
        { groupId },
      )).map((row) => this.#openField(row, 'note'));
      const coachAccounts = await this.#rows(
        transaction,
        'SELECT * FROM coach_accounts WHERE account_id = :accountId',
        { accountId },
      );
      const coachLinks = await this.#rows(
        transaction,
        `SELECT * FROM coach_links
          WHERE coach_account_id = :accountId OR client_account_id = :accountId
          ORDER BY created_at`,
        { accountId },
      );
      const mealPhotoAccess = await this.#rows(
        transaction,
        'SELECT * FROM meal_photo_access WHERE account_id = :accountId',
        { accountId },
      );
      const memberPosts = await this.#rows(
        transaction,
        'SELECT * FROM member_posts WHERE account_id = :accountId ORDER BY created_at',
        { accountId },
      );
      // 022/FR-010: saved cycle estimates belong to the account and travel with the export.
      const cycleEstimates = await this.#rows(
        transaction,
        `SELECT * FROM member_cycle_estimates
          WHERE account_id = :accountId ORDER BY created_at`,
        { accountId },
      );
      return {
        group,
        inventoryItems,
        usageLogs,
        protocols,
        scheduledDoses,
        doseAdjustments,
        purchaseOrders,
        purchaseOrderItems,
        labResults,
        labResultValues,
        memberWeights,
        progressPhotos,
        profiles,
        routines,
        routineDays,
        routineExercises,
        trainingSessions,
        trainingSets,
        trainingPreferences,
        weightRecords,
        follows,
        sessionPosts,
        sessionComments,
        sessionReactions,
        diaryEntries,
        nutritionSettings,
        measurements,
        ownFoods,
        favoriteFoods,
        avoidedFoods,
        homeFoods,
        memberMeasures,
        savedMeals,
        savedMealItems,
        savedMealDiets,
        waterEntries,
        nutritionGoals,
        recordedTargets,
        nutritionAssessments,
        planItems,
        plannedDishes,
        planOutcomes,
        shoppingTicks,
        dayCheckIns,
        nutritionReminders,
        timelineMarks,
        memberDietChoices,
        prescriptionSuggestions,
        prescriptionAcceptances,
        nutritionGrants,
        nutritionGrantReads,
        routineActivations,
        routineWindows,
        injectionSites,
        injectionGroups,
        coachAccounts,
        coachLinks,
        mealPhotoAccess,
        memberPosts,
        cycleEstimates,
      };
    });
  }

  async audit(accountId: string, groupId: string, exportId: string, at: Date): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO audit_events (
         id, operator_id, roles, action, target, before_values, after_values,
         occurred_at, origin, result, correlation_id
       ) VALUES (
         :id, :accountId, :roles, 'group-export', :exportId, NULL, NULL,
         :at, 'api', 'allowed', :id
       )`,
      {
        id: randomUUID(),
        accountId,
        roles: JSON.stringify(['account']),
        exportId,
        at,
      },
    ));
  }

  #openPayload(stored: unknown): GroupExportPayload {
    const sealed = typeof stored === 'string' ? stored : String(stored);
    return JSON.parse(this.#vault.open(sealed)) as GroupExportPayload;
  }

  #openField(row: Row, field: string): Row {
    const value = row[field];
    if (typeof value !== 'string' || value === '') {
      return row;
    }
    return { ...row, [field]: this.#vault.open(value) };
  }

  #openText(row: Row, sealedField: string, openField: string): Row {
    const value = row[sealedField];
    if (typeof value !== 'string' || value === '') {
      return row;
    }
    const rest = { ...row };
    delete rest[sealedField];
    return { ...rest, [openField]: this.#vault.open(value) };
  }

  #openSealed(row: Row, sealedField: string, openField: string): Row {
    const value = row[sealedField];
    if (typeof value !== 'string' || value === '') {
      return row;
    }
    const opened = this.#vault.open(value);
    const rest = { ...row };
    delete rest[sealedField];
    try {
      return { ...rest, [openField]: JSON.parse(opened) };
    } catch {
      // Expected: an old value was sealed as plain text.
      return { ...rest, [openField]: opened };
    }
  }

  async #rows(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<Row[]> {
    return await this.#query(transaction, sql, replacements) as Row[];
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }
}
