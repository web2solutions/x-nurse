import { randomUUID } from 'node:crypto';
import type { Sequelize, Transaction } from 'sequelize';
import { PrescriptionDose } from '@x-nurse/domain';
import type { StoredSuggestion, SuggestionBody } from '@x-nurse/application';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';
import SuggestionBodyCodec from './suggestion-body-codec';

type Row = Record<string, unknown>;

/** Older readable bodies sealed by one board read (decision 0040). */
const sealBatch = 20;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** Reads and writes prescription suggestions (025). */
export default class PostgresPrescriptionStore {
  readonly #sequelize: Sequelize;

  readonly #codec: SuggestionBodyCodec;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#codec = new SuggestionBodyCodec(vault);
  }

  async board(memberId: string): Promise<{
    suggestions: StoredSuggestion[];
    coach: boolean;
    pendingConsents: { id: string; coachName: string }[];
    activeCoaches: { id: string; coachName: string }[];
    clients: { id: string; email: string; state: string; name: string | null }[];
    history: StoredSuggestion[];
  }> {
    const platform = await this.#platformBody(memberId);
    await this.#ensurePlatform(memberId, platform);
    // A transaction of its own: the batch holds rows of other members, and holding them while
    // waiting for this member's row could deadlock two board reads.
    await this.#auth((transaction) => this.#sealReadable(transaction));
    return this.#auth(async (transaction) => {
      const suggestions = await this.#rows(
        transaction,
        `SELECT ${SuggestionBodyCodec.columns}
           FROM prescription_suggestions
          WHERE member_account_id = :memberId AND state = 'open'
          ORDER BY created_at`,
        { memberId },
      );
      const history = await this.#rows(
        transaction,
        `SELECT ${SuggestionBodyCodec.columns}
           FROM prescription_suggestions
          WHERE member_account_id = :memberId AND state <> 'open'
          ORDER BY decided_at DESC NULLS LAST, created_at DESC`,
        { memberId },
      );
      const coach = await this.#rows(
        transaction,
        'SELECT 1 FROM coach_accounts WHERE account_id = :memberId LIMIT 1',
        { memberId },
      );
      const pending = await this.#rows(
        transaction,
        `SELECT l.id, split_part(a.email, '@', 1) AS coach_name
           FROM coach_links l
           JOIN accounts a ON a.id = l.coach_account_id
          WHERE l.client_account_id = :memberId AND l.state = 'invited'`,
        { memberId },
      );
      const active = await this.#rows(
        transaction,
        `SELECT l.id, split_part(a.email, '@', 1) AS coach_name
           FROM coach_links l
           JOIN accounts a ON a.id = l.coach_account_id
          WHERE l.client_account_id = :memberId AND l.state = 'consented'`,
        { memberId },
      );
      const clients = await this.#rows(
        transaction,
        `SELECT l.id, l.client_email, l.state, split_part(a.email, '@', 1) AS name
           FROM coach_links l
           LEFT JOIN accounts a ON a.id = l.client_account_id
          WHERE l.coach_account_id = :memberId AND l.state <> 'withdrawn'
          ORDER BY l.created_at`,
        { memberId },
      );
      return {
        suggestions: suggestions.map((row) => this.#codec.view(row)),
        coach: coach.length > 0,
        pendingConsents: pending.map((row) => ({
          id: String(row.id), coachName: String(row.coach_name),
        })),
        activeCoaches: active.map((row) => ({
          id: String(row.id), coachName: String(row.coach_name),
        })),
        clients: clients.map((row) => ({
          id: String(row.id),
          email: String(row.client_email),
          state: String(row.state),
          name: row.name === null || row.name === undefined ? null : String(row.name),
        })),
        history: history.map((row) => this.#codec.view(row)),
      };
    });
  }

  async declareCoach(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, async (transaction) => {
      await this.#rows(
        transaction,
        `INSERT INTO coach_accounts (account_id, declared_at) VALUES (:memberId, now())
         ON CONFLICT (account_id) DO NOTHING`,
        { memberId },
      );
    });
  }

  async inviteClient(coachId: string, email: string): Promise<'invited' | 'missing' | 'not_coach'> {
    const address = email.trim().toLowerCase();
    return this.#auth(async (transaction) => {
      const coach = await this.#rows(
        transaction,
        'SELECT 1 FROM coach_accounts WHERE account_id = :coachId LIMIT 1',
        { coachId },
      );
      if (coach.length === 0) return 'not_coach';
      const found = await this.#rows(
        transaction,
        'SELECT id FROM accounts WHERE email = :address',
        { address },
      );
      if (found.length === 0) return 'missing';
      await this.#rows(
        transaction,
        `INSERT INTO coach_links (id, coach_account_id, client_account_id, client_email, state, created_at)
         VALUES (:id, :coachId, :clientId, :address, 'invited', now())`,
        {
          id: randomUUID(), coachId, clientId: String(found[0]!.id), address,
        },
      );
      return 'invited';
    });
  }

  async consent(clientId: string, linkId: string): Promise<boolean> {
    return withAccount(this.#sequelize, clientId, async (transaction) => {
      const updated = await this.#rows(
        transaction,
        `UPDATE coach_links SET state = 'consented', consented_at = now()
          WHERE id = :linkId AND client_account_id = :clientId AND state = 'invited'
          RETURNING id`,
        { linkId, clientId },
      );
      return updated.length === 1;
    });
  }

  async withdraw(clientId: string, linkId: string): Promise<boolean> {
    return withAccount(this.#sequelize, clientId, async (transaction) => {
      const updated = await this.#rows(
        transaction,
        `UPDATE coach_links SET state = 'withdrawn', ended_at = now()
          WHERE id = :linkId AND client_account_id = :clientId AND state = 'consented'
          RETURNING id`,
        { linkId, clientId },
      );
      return updated.length === 1;
    });
  }

  async coachSuggest(coachId: string, linkId: string, body: SuggestionBody): Promise<boolean> {
    return this.#auth(async (transaction) => {
      const link = await this.#rows(
        transaction,
        `SELECT client_account_id FROM coach_links
          WHERE id = :linkId AND coach_account_id = :coachId AND state = 'consented'`,
        { linkId, coachId },
      );
      if (link.length === 0 || link[0]!.client_account_id === null) return false;
      const coach = await this.#rows(
        transaction,
        'SELECT email FROM accounts WHERE id = :coachId',
        { coachId },
      );
      await this.#insert(transaction, {
        memberId: String(link[0]!.client_account_id),
        authorKind: 'coach',
        authorId: coachId,
        authorName: String(coach[0]?.email ?? 'Coach').split('@')[0] ?? 'Coach',
        authorDetail: 'Coach',
        body,
      });
      return true;
    });
  }

  async memberOfGrant(professionalId: string, grantId: string): Promise<string | null> {
    return this.#auth(async (transaction) => {
      const rows = await this.#rows(
        transaction,
        `SELECT account_id FROM nutrition_grants
          WHERE id = :grantId AND professional_id = :professionalId`,
        { grantId, professionalId },
      );
      return rows[0]?.account_id ? String(rows[0].account_id) : null;
    });
  }

  async professionalMaySuggest(professionalId: string, memberId: string): Promise<boolean> {
    return this.#auth(async (transaction) => {
      const rows = await this.#rows(
        transaction,
        `SELECT 1
           FROM nutrition_grants g
           JOIN professional_accounts p ON p.id = g.professional_id
          WHERE g.professional_id = :professionalId
            AND g.account_id = :memberId
            AND g.confirmed_at IS NOT NULL
            AND g.ended_at IS NULL
            AND g.expires_at > now()
            AND p.status = 'approved'
            AND p.kind IS NOT NULL
            AND p.country IS NOT NULL
            AND p.authority IS NOT NULL`,
        { professionalId, memberId },
      );
      return rows.length === 1;
    });
  }

  async professionalSuggest(
    professionalId: string,
    memberId: string,
    body: SuggestionBody,
  ): Promise<boolean> {
    if (!await this.professionalMaySuggest(professionalId, memberId)) return false;
    return this.#auth(async (transaction) => {
      const professional = await this.#rows(
        transaction,
        'SELECT name, kind, country, authority FROM professional_accounts WHERE id = :professionalId',
        { professionalId },
      );
      const row = professional[0];
      if (!row) return false;
      await this.#insert(transaction, {
        memberId,
        authorKind: 'professional',
        authorId: professionalId,
        authorName: String(row.name),
        authorDetail: `${row.kind} · ${row.country} · ${row.authority}`,
        body,
      });
      await this.#rows(
        transaction,
        `INSERT INTO nutrition_grant_reads (grant_id, account_id, section, read_at)
         SELECT g.id, g.account_id, 'suggestion', now()
           FROM nutrition_grants g
          WHERE g.professional_id = :professionalId AND g.account_id = :memberId
            AND g.confirmed_at IS NOT NULL AND g.ended_at IS NULL
          LIMIT 1`,
        { professionalId, memberId },
      );
      return true;
    });
  }

  async dismiss(
    memberId: string,
    suggestionId: string,
  ): Promise<StoredSuggestion | null> {
    if (!uuid.test(suggestionId)) return null;
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const updated = await this.#rows(
        transaction,
        `UPDATE prescription_suggestions
            SET state = 'dismissed', decided_at = now()
          WHERE id = :suggestionId AND member_account_id = :memberId AND state = 'open'
          RETURNING ${SuggestionBodyCodec.columns}`,
        { suggestionId, memberId },
      );
      return updated[0] ? this.#codec.view(updated[0]) : null;
    });
  }

  async exportRows(memberId: string): Promise<{
    suggestions: StoredSuggestion[];
    acceptance: {
      dietSlug: string | null; targetCalories: number | null; trainingLoadKg: number | null;
    } | null;
  }> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const suggestions = await this.#rows(
        transaction,
        `SELECT ${SuggestionBodyCodec.columns}
           FROM prescription_suggestions
          WHERE member_account_id = :memberId
          ORDER BY created_at`,
        { memberId },
      );
      const accepted = await this.#rows(
        transaction,
        `SELECT diet_slug, target_calories, training_load_kg
           FROM prescription_acceptances WHERE account_id = :memberId`,
        { memberId },
      );
      const row = accepted[0];
      return {
        suggestions: suggestions.map((item) => this.#codec.view(item)),
        acceptance: row === undefined ? null : {
          dietSlug: row.diet_slug === null || row.diet_slug === undefined
            ? null : String(row.diet_slug),
          targetCalories: row.target_calories === null || row.target_calories === undefined
            ? null : Number(row.target_calories),
          trainingLoadKg: row.training_load_kg === null || row.training_load_kg === undefined
            ? null : Number(row.training_load_kg),
        },
      };
    });
  }

  async supervise(coachId: string, linkId: string): Promise<{
    clientId: string;
    suggestions: StoredSuggestion[];
    snapshot: { dietSlug: string | null; protocols: number; diary: number; doses: number };
  } | null> {
    const link = await this.#auth(async (transaction) => this.#rows(
      transaction,
      `SELECT client_account_id FROM coach_links
        WHERE id = :linkId AND coach_account_id = :coachId AND state = 'consented'`,
      { linkId, coachId },
    ));
    if (link.length === 0 || link[0]!.client_account_id === null) return null;
    const clientId = String(link[0]!.client_account_id);
    const board = await this.board(clientId);
    return {
      clientId,
      suggestions: [...board.suggestions, ...board.history],
      snapshot: await this.snapshot(clientId),
    };
  }

  async snapshot(memberId: string): Promise<{
    dietSlug: string | null; protocols: number; diary: number; doses: number;
  }> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const diet = await this.#rows(
        transaction,
        'SELECT diet_slug FROM member_diet_choices WHERE account_id = :memberId',
        { memberId },
      );
      const protocols = await this.#rows(
        transaction,
        `SELECT count(*)::int AS n FROM protocols p
           JOIN accounts a ON a.group_id = p.group_id WHERE a.id = :memberId`,
        { memberId },
      );
      const diary = await this.#rows(
        transaction,
        'SELECT count(*)::int AS n FROM diary_entries WHERE account_id = :memberId',
        { memberId },
      );
      const doses = await this.#rows(
        transaction,
        `SELECT count(*)::int AS n FROM scheduled_doses d
           JOIN accounts a ON a.group_id = d.group_id WHERE a.id = :memberId`,
        { memberId },
      );
      return {
        dietSlug: diet[0]?.diet_slug ? String(diet[0].diet_slug) : null,
        protocols: Number(protocols[0]?.n ?? 0),
        diary: Number(diary[0]?.n ?? 0),
        doses: Number(doses[0]?.n ?? 0),
      };
    });
  }

  async #platformBody(memberId: string): Promise<SuggestionBody> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const goal = await this.#rows(
        transaction,
        'SELECT goal FROM nutrition_settings WHERE account_id = :memberId',
        { memberId },
      );
      const choice = await this.#rows(
        transaction,
        'SELECT diet_slug FROM member_diet_choices WHERE account_id = :memberId',
        { memberId },
      );
      const target = await this.#rows(
        transaction,
        `SELECT calories FROM recorded_targets
          WHERE account_id = :memberId ORDER BY effective_day DESC LIMIT 1`,
        { memberId },
      );
      const training = await this.#rows(
        transaction,
        `SELECT r.title, e.target_load_kg
           FROM routines r
           JOIN routine_days d ON d.routine_id = r.id
           JOIN routine_exercises e ON e.day_id = d.id
          WHERE r.account_id = :memberId
          ORDER BY d.position, e.position LIMIT 1`,
        { memberId },
      );
      const protocol = await this.#rows(
        transaction,
        `SELECT p.id, p.name, p.dose_mg, p.frequency, p.weekday, pr.common_dose,
                pr.name AS product_name
           FROM protocols p
           JOIN members m ON m.id = p.member_id
           LEFT JOIN products pr ON pr.id = p.product_id
          WHERE m.account_id = :memberId AND p.state <> 'completed'
          ORDER BY p.created_at DESC LIMIT 1`,
        { memberId },
      );
      const dietSlug = choice[0]?.diet_slug
        ? String(choice[0].diet_slug)
        : PrescriptionDose.diet(goal[0]?.goal ? String(goal[0].goal) : null);
      const menu = dietSlug === null ? [] : (await this.#rows(
        transaction,
        `SELECT r.name FROM diet_menus m
           JOIN catalog_recipes r ON r.id = m.recipe_id AND r.retired = false
          WHERE m.diet_slug = :dietSlug AND m.day_kind = 'rest'
            AND NOT EXISTS (
              SELECT 1 FROM diet_menus o JOIN catalog_recipes gone ON gone.id = o.recipe_id
               WHERE o.diet_slug = m.diet_slug AND o.day_kind = m.day_kind AND gone.retired)
          ORDER BY m.occasion`,
        { dietSlug },
      )).map((row) => String(row.name));
      const protocolDose = protocol[0]?.dose_mg === null || protocol[0]?.dose_mg === undefined
        ? null
        : `${protocol[0].dose_mg} mg`;
      const catalogDose = protocol[0]?.common_dose ? String(protocol[0].common_dose) : null;
      const dose = PrescriptionDose.suggest(protocolDose, catalogDose);
      const substance = protocol[0]?.product_name ?? protocol[0]?.name ?? null;
      return {
        dietSlug: dietSlug === 'detox' ? null : dietSlug,
        targetCalories: target[0]?.calories === undefined ? null : Number(target[0].calories),
        menu,
        trainingTitle: training[0]?.title ? String(training[0].title) : null,
        trainingLoadKg: training[0]?.target_load_kg === null
          || training[0]?.target_load_kg === undefined
          ? null
          : Number(training[0].target_load_kg),
        substance: substance === null ? null : String(substance),
        protocolId: protocol[0] ? String(protocol[0].id) : null,
        doseText: dose.doseText,
        doseRange: dose.rangeText,
        frequencyText: protocol[0]?.frequency ? String(protocol[0].frequency) : null,
        weekday: protocol[0]?.weekday === null || protocol[0]?.weekday === undefined
          ? null
          : Number(protocol[0].weekday),
      };
    });
  }

  async #ensurePlatform(memberId: string, body: SuggestionBody): Promise<void> {
    await this.#auth(async (transaction) => {
      const open = await this.#rows(
        transaction,
        `SELECT id FROM prescription_suggestions
          WHERE member_account_id = :memberId AND author_kind = 'platform' AND state = 'open'`,
        { memberId },
      );
      if (open[0]) {
        await this.#rows(
          transaction,
          `UPDATE prescription_suggestions SET body = NULL, body_sealed = :sealed
            WHERE id = :id AND state = 'open'`,
          { id: String(open[0].id), sealed: this.#codec.seal(body) },
        );
        return;
      }
      await this.#insert(transaction, {
        memberId,
        authorKind: 'platform',
        authorId: null,
        authorName: 'X-Coach',
        authorDetail: '',
        body,
      });
    });
  }

  /** Seals a few bodies written before decision 0040; a row another request holds is left to it. */
  async #sealReadable(transaction: Transaction): Promise<void> {
    const rows = await this.#rows(
      transaction,
      `SELECT id, body FROM prescription_suggestions
        WHERE body IS NOT NULL ORDER BY created_at LIMIT ${sealBatch}
          FOR UPDATE SKIP LOCKED`,
      {},
    );
    await rows.reduce(async (previous, row) => {
      await previous;
      await this.#rows(
        transaction,
        'UPDATE prescription_suggestions SET body = NULL, body_sealed = :sealed WHERE id = :id',
        { id: String(row.id), sealed: this.#codec.seal(row.body) },
      );
    }, Promise.resolve());
  }

  async #insert(transaction: Transaction, input: {
    memberId: string;
    authorKind: string;
    authorId: string | null;
    authorName: string;
    authorDetail: string;
    body: SuggestionBody;
  }): Promise<void> {
    await this.#rows(
      transaction,
      `INSERT INTO prescription_suggestions (
         id, member_account_id, author_kind, author_id, author_name, author_detail, body_sealed, state, created_at
       ) VALUES (
         :id, :memberId, :authorKind, :authorId, :authorName, :authorDetail, :sealed, 'open', now()
       )`,
      {
        memberId: input.memberId,
        authorKind: input.authorKind,
        authorId: input.authorId,
        authorName: input.authorName,
        authorDetail: input.authorDetail,
        id: randomUUID(),
        sealed: this.#codec.seal(input.body),
      },
    );
  }

  async #auth<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      return work(transaction);
    });
  }

  async #rows(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<Row[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as Row[];
  }
}
