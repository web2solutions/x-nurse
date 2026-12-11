import { randomUUID } from 'node:crypto';
import {
  CustomerSignUp,
  InventoryKeeper,
  LogDiaryEntry,
  NutritionMember,
  StartProgram,
  type AccountRecord,
  type CustomerContext,
} from '@x-nurse/application';
import {
  ArgonHasher,
  bundledBreachedPasswords,
  hashPassword,
  HealthFieldVault,
  PostgresAuthStore,
  PostgresCatalogStore,
  PostgresDiaryStore,
  PostgresFoodStore,
  PostgresInventoryStore,
  PostgresMeasurementStore,
  PostgresNutritionSettingsStore,
  PostgresProfileStore,
  PostgresProgramStore,
  PostgresRoutineStore,
  PostgresScheduleStore,
  PostgresWeightStore,
  RandomTokens,
  SystemClock,
  UuidSource,
} from '@x-nurse/adapters';
import type { NutritionGoal, PortionUnit, ProfileActivity } from '@x-nurse/domain';

type Database = ConstructorParameters<typeof PostgresAuthStore>[0];

type BreachList = { isBreached(password: string): boolean };

export type DemoReport = {
  skipped: 'production' | 'catalog' | null;
  accounts: number;
  operator: boolean;
  items: number;
  routines: number;
  meals: number;
};

type Person = {
  email: string;
  sex: 'male' | 'female';
  birth: string;
  height: number;
  weight: number;
  activity: ProfileActivity;
  goal: NutritionGoal;
  title: string;
};

const zone = 'America/Sao_Paulo';

const people: readonly Person[] = [
  {
    email: 'cliente@x-nurse.test',
    sex: 'female',
    birth: '1992-04-03',
    height: 168,
    weight: 64,
    activity: 'moderate',
    goal: 'lose-fat',
    title: 'Plano de recomposição',
  },
  {
    email: 'cliente-2@x-nurse.test',
    sex: 'male',
    birth: '1988-11-19',
    height: 178,
    weight: 82,
    activity: 'active',
    goal: 'gain-muscle',
    title: 'Plano de hipertrofia',
  },
  {
    email: 'cliente-3@x-nurse.test',
    sex: 'female',
    birth: '1996-01-28',
    height: 162,
    weight: 58,
    activity: 'moderate',
    goal: 'maintain',
    title: 'Plano de base',
  },
  {
    email: 'cliente-4@x-nurse.test',
    sex: 'male',
    birth: '1984-07-12',
    height: 183,
    weight: 90,
    activity: 'athlete',
    goal: 'maintain',
    title: 'Plano de força',
  },
  {
    email: 'cliente-5@x-nurse.test',
    sex: 'female',
    birth: '1990-09-09',
    height: 170,
    weight: 70,
    activity: 'active',
    goal: 'gain-muscle',
    title: 'Plano de condicionamento',
  },
];

const stock = [
  { slug: 'bpc-157', peptide: true, totalMg: 5 },
  { slug: 'tb-500', peptide: true, totalMg: 5 },
  { slug: 'ipamorelin', peptide: true, totalMg: 5 },
  { slug: 'anavar', peptide: false, totalMg: 500 },
  { slug: 'testosterone', peptide: false, totalMg: 1000 },
  { slug: 'vitamin-c', peptide: false, totalMg: 300 },
  { slug: 'vitamin-e', peptide: false, totalMg: 200 },
  { slug: 'magnesium-taurate', peptide: false, totalMg: 300 },
] as const;

const meals: readonly { name: string; grams: number }[] = [
  { name: 'Aveia', grams: 40 },
  { name: 'Filé de Frango', grams: 150 },
  { name: 'Arroz Branco', grams: 150 },
  { name: 'Feijão Carioca', grams: 80 },
  { name: 'Banana', grams: 100 },
];

const trainingDays = [
  {
    label: 'Dia A',
    lines: [
      {
        exerciseName: 'Agachamento',
        setCount: 4,
        repLow: 5,
        repHigh: 8,
        restSeconds: 120,
      },
      {
        exerciseName: 'Supino reto',
        setCount: 4,
        repLow: 6,
        repHigh: 10,
        restSeconds: 90,
      },
      {
        exerciseName: 'Remada curvada',
        setCount: 3,
        repLow: 8,
        repHigh: 12,
        restSeconds: 90,
      },
    ],
  },
  {
    label: 'Dia B',
    lines: [
      {
        exerciseName: 'Levantamento terra',
        setCount: 3,
        repLow: 5,
        repHigh: 5,
        restSeconds: 180,
      },
      {
        exerciseName: 'Desenvolvimento',
        setCount: 3,
        repLow: 6,
        repHigh: 10,
        restSeconds: 90,
      },
      {
        exerciseName: 'Barra fixa',
        setCount: 3,
        repLow: 5,
        repHigh: 10,
        restSeconds: 90,
      },
    ],
  },
];

const signer = {
  sign: (): string => '',
};

export function requireSeedStep(ok: boolean, message: string): asserts ok {
  if (!ok) {
    throw new Error(message);
  }
}

const empty: DemoReport = {
  skipped: null, accounts: 0, operator: false, items: 0, routines: 0, meals: 0,
};

async function catalogReady(database: Database): Promise<boolean> {
  const catalog = new PostgresCatalogStore(database).publicView();
  const found = await Promise.all(stock.map((item) => catalog.publishedProduct(item.slug)));
  return found.every((product) => product !== null);
}

async function mealFoods(database: Database): Promise<{ id: string; grams: number }[]> {
  const store = new PostgresFoodStore(database);
  const rows = await Promise.all(meals.map(async (meal) => {
    const hits = await store.search(meal.name);
    const food = hits.find((hit) => hit.namePt === meal.name);
    return food ? { id: food.id, grams: meal.grams } : null;
  }));
  if (rows.some((row) => row === null)) {
    throw new Error('seed: the demo meal foods are not in the food snapshot.');
  }
  return rows as { id: string; grams: number }[];
}

/** The local operators: one per role of 003 section 6.1, plus one that holds two roles. */
export const demoOperators: readonly { email: string; roles: readonly string[] }[] = [
  { email: 'admin@x-nurse.test', roles: ['super admin'] },
  { email: 'editor@x-nurse.test', roles: ['catalog editor'] },
  { email: 'suporte@x-nurse.test', roles: ['support'] },
  { email: 'financeiro@x-nurse.test', roles: ['affiliate finance'] },
  { email: 'multi@x-nurse.test', roles: ['support', 'catalog editor'] },
];

async function insertOperator(
  owner: Database,
  email: string,
  password: string,
  roles: readonly string[],
): Promise<boolean> {
  const [rows] = await owner.query(
    'SELECT id FROM operators WHERE email = :email',
    { replacements: { email } },
  );
  if ((rows as { id: string }[]).length > 0) {
    return true;
  }
  await owner.query(
    `INSERT INTO operators (id, email, password_hash, roles)
     VALUES (:id, :email, :passwordHash, ARRAY[:roles]::text[])`,
    {
      replacements: {
        id: randomUUID(),
        email,
        passwordHash: await hashPassword(password),
        roles: [...roles],
      },
    },
  );
  return true;
}

/**
 * Five local customer accounts and five operators (one per role, one with two roles), each
 * customer stocking three peptides, two steroids, and three supplements, plus a meal day and
 * a training plan (006/FR-023).
 * Production never creates them. A second run changes nothing.
 */
export default class UsageDemo {
  static readonly password = 'x-nurse-local-seed';

  static readonly customerEmail = people[0]!.email;

  static readonly operatorEmail = 'admin@x-nurse.test';

  readonly #breached: BreachList;

  readonly #clock = new SystemClock();

  readonly #ids = new UuidSource();

  constructor(breached: BreachList = bundledBreachedPasswords()) {
    this.#breached = breached;
  }

  async apply(
    database: Database,
    owner: Database | null,
    env: Record<string, string | undefined>,
  ): Promise<DemoReport> {
    if (env.APP_ENV === 'production' || env.NODE_ENV === 'production') {
      return { ...empty, skipped: 'production' };
    }
    if (this.#breached.isBreached(UsageDemo.password)) {
      throw new Error('seed: the local demo password is on the breached list.');
    }
    if (!await catalogReady(database)) {
      return { ...empty, skipped: 'catalog' };
    }
    const vault = new HealthFieldVault(UsageDemo.#keys(env.HEALTH_FIELD_KEYS ?? ''));
    const foods = await mealFoods(database);
    const report = { ...empty };
    await people.reduce(async (previous, person) => {
      await previous;
      const counts = await this.#person(database, vault, person, foods);
      report.accounts += counts.accounts;
      report.items += counts.items;
      report.meals += counts.meals;
      report.routines += counts.routines;
    }, Promise.resolve());
    if (owner) {
      const created = await demoOperators.reduce(async (previous, operator) => (
        await previous && insertOperator(owner, operator.email, UsageDemo.password, operator.roles)
      ), Promise.resolve(true));
      report.operator = created;
      await UsageDemo.#supportCases(owner);
    }
    return report;
  }

  /**
   * Data for the Exclusões screen (003/FR-013): an open deletion request on the second
   * customer. The sealed profiles the customers already get feed the reveal (FR-012). The
   * request is written once; a later run leaves it as it is.
   */
  static async #supportCases(owner: Database): Promise<void> {
    await UsageDemo.#feedback(owner);
    await UsageDemo.#content(owner);
    await UsageDemo.#legal(owner);
    await UsageDemo.#affiliates(owner);
    await UsageDemo.#operations(owner);
    const [members] = await owner.query(
      `SELECT a.id AS account_id, a.email, m.id AS member_id, m.group_id
         FROM accounts a JOIN members m ON m.account_id = a.id
        WHERE a.email = 'cliente-2@x-nurse.test'`,
    );
    const byEmail = new Map((members as {
      account_id: string; email: string; member_id: string; group_id: string;
    }[]).map((row) => [row.email, row]));
    const second = byEmail.get('cliente-2@x-nurse.test');
    const [admins] = await owner.query(
      "SELECT id FROM operators WHERE email = 'suporte@x-nurse.test'",
    );
    const operatorId = (admins as { id: string }[])[0]?.id;
    if (second && operatorId) {
      await owner.query(
        `INSERT INTO deletion_requests (id, account_id, account_email, reason,
           requested_by_operator, requested_via, token_hash, requested_at, expires_at)
         SELECT :id, :accountId, :email, 'Pedido de demonstração do seed local',
           :operatorId, 'support', :tokenHash, now(), now() + interval '7 days'
          WHERE NOT EXISTS (SELECT 1 FROM deletion_requests WHERE account_id = :accountId)`,
        {
          replacements: {
            id: randomUUID(),
            accountId: second.account_id,
            email: second.email,
            operatorId,
            tokenHash: `seed-${randomUUID()}`,
          },
        },
      );
    }
  }

  /**
   * Feedback from the demo customers for the Feedback screen (003/FR-015): one new bug, one
   * suggestion already read, one resolved with a support note, and one without contact.
   * Written only while the table is empty, so a later run leaves triage as it is.
   */
  /**
   * Editorial data for the content screens (003/FR-025 to FR-027; 006/FR-019): two guide
   * categories, a glossary draft for each product category and evidence grade (names in both
   * languages, no definition, origin import), one guide article draft, and one news draft.
   * Rows are matched by slug, so a later run adds nothing and keeps the editors' changes.
   */
  static async #content(owner: Database): Promise<void> {
    await owner.query(
      `INSERT INTO guide_categories (id, slug, name_en, name_pt) VALUES
         (:a, 'preparo', 'Preparation', 'Preparo'), (:b, 'evidencia', 'Evidence', 'Evidência')
       ON CONFLICT (slug) DO NOTHING`,
      { replacements: { a: randomUUID(), b: randomUUID() } },
    );
    const [categories] = await owner.query(
      'SELECT slug, name_en, name_pt FROM product_categories ORDER BY slug',
    );
    const grades = ['A', 'B', 'C', 'D'].map((grade) => ({
      slug: `grau-de-evidencia-${grade.toLowerCase()}`,
      name_en: `Evidence grade ${grade}`,
      name_pt: `Grau de evidência ${grade}`,
    }));
    const vocabulary = [
      ...(categories as { slug: string; name_en: string; name_pt: string }[]), ...grades,
    ];
    await vocabulary.reduce(async (previous, term) => {
      await previous;
      await owner.query(
        `INSERT INTO glossary_terms (id, slug, origin, term_en, term_pt)
         VALUES (:id, :slug, 'import', :en, :pt) ON CONFLICT (slug) DO NOTHING`,
        {
          replacements: {
            id: randomUUID(), slug: term.slug, en: term.name_en, pt: term.name_pt,
          },
        },
      );
    }, Promise.resolve());
    await owner.query(
      `INSERT INTO guide_articles (id, slug, category_id, title_pt, title_en, summary_pt,
         summary_en, body_en, article_date)
       SELECT :id, 'como-reconstituir-um-peptideo', c.id, 'Como reconstituir um peptídeo',
         'How to reconstitute a peptide', 'Do pó ao frasco pronto, passo a passo.',
         'From powder to a ready vial, step by step.',
         'Add the diluent slowly along the vial wall and swirl gently.', current_date
         FROM guide_categories c WHERE c.slug = 'preparo'
       ON CONFLICT (slug) DO NOTHING`,
      { replacements: { id: randomUUID() } },
    );
    await owner.query(
      `INSERT INTO news_items (id, slug, title_pt, title_en, summary_pt, summary_en, source,
         destination, news_date)
       VALUES (:id, 'novo-guia-de-armazenamento', 'Novo guia de armazenamento',
         'New storage guide', 'Como guardar frascos abertos e fechados.',
         'How to keep sealed and opened vials.', 'Equipe x-nurse',
         'https://x-nurse.app/guia', current_date)
       ON CONFLICT (slug) DO NOTHING`,
      { replacements: { id: randomUUID() } },
    );
  }

  /**
   * Terms of use and privacy policy, version 1 each (003/FR-024), accepted by every demo
   * account so the app opens; a super admin publishing version 2 then shows the acceptance
   * screen. Nothing is written when a version already exists.
   */
  static async #legal(owner: Database): Promise<void> {
    const documents = [
      ['terms', 'Termos de uso de demonstração do x-nurse. O app organiza a rotina do grupo e não substitui orientação profissional.',
        'x-nurse demo terms of use. The app organizes the group routine and does not replace professional advice.'],
      ['privacy', 'Política de privacidade de demonstração. Dados de saúde ficam cifrados e só são abertos pelo suporte com justificativa registrada.',
        'Demo privacy policy. Health data stays encrypted and support opens it only with a recorded justification.'],
    ];
    await documents.reduce(async (previous, [kind, pt, en]) => {
      await previous;
      await owner.query(
        `INSERT INTO legal_documents (kind, version, body_pt, body_en, published_at)
         SELECT :kind, 1, :pt, :en, now()
          WHERE NOT EXISTS (SELECT 1 FROM legal_documents WHERE kind = :kind)`,
        { replacements: { kind, pt, en } },
      );
    }, Promise.resolve());
    await owner.query(
      `INSERT INTO legal_acceptances (account_id, kind, version, accepted_at)
       SELECT a.id, d.kind, max(d.version), now() FROM accounts a CROSS JOIN legal_documents d
        GROUP BY a.id, d.kind
       ON CONFLICT DO NOTHING`,
    );
  }

  /**
   * Scheduled work and exchange rates for the operations screens (003/FR-019, FR-020): a week of
   * daily draft sweeps with one failed run two days ago, and 24 hourly automatic rates with a
   * manual rate on the latest hour. Nothing is written when a rate exists.
   */
  static async #operations(owner: Database): Promise<void> {
    const [existing] = await owner.query('SELECT 1 FROM exchange_rates LIMIT 1');
    if ((existing as unknown[]).length > 0) {
      return;
    }
    await owner.query(
      `INSERT INTO scheduled_runs (id, job, started_at, finished_at, affected, status, failures, error)
       SELECT gen_random_uuid(), 'training-drafts',
              date_trunc('day', now()) - (n || ' days')::interval + interval '3 hours',
              date_trunc('day', now()) - (n || ' days')::interval + interval '3 hours 2 seconds',
              CASE WHEN n = 2 THEN 0 ELSE n END,
              CASE WHEN n = 2 THEN 'failed' ELSE 'succeeded' END,
              CASE WHEN n = 2 THEN 1 ELSE 0 END,
              CASE WHEN n = 2 THEN 'Tempo esgotado ao falar com o banco' END
         FROM generate_series(1, 7) AS n`,
    );
    await owner.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, recorded_at)
       SELECT date_trunc('hour', now()) - (n || ' hours')::interval, 'automatic',
              round((5.10 + sin(n / 4.0) * 0.05)::numeric, 4),
              date_trunc('hour', now()) - (n || ' hours')::interval + interval '1 minute'
         FROM generate_series(0, 23) AS n`,
    );
    await owner.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, reason, recorded_at)
       VALUES (date_trunc('hour', now()), 'manual', 5.1200,
               'Fonte automática divergente; cotação conferida no Banco Central', now())`,
    );
  }

  /**
   * Two affiliates for the finance screens (003/FR-016, FR-017): cliente@ brought three demo
   * accounts (one commission of each open state) and has a payout waiting and one paid;
   * cliente-3@ has clicks and nothing else. Nothing is written when an affiliate exists.
   */
  static async #affiliates(owner: Database): Promise<void> {
    const [existing] = await owner.query('SELECT 1 FROM affiliates LIMIT 1');
    if ((existing as unknown[]).length > 0) {
      return;
    }
    const [accounts] = await owner.query(
      "SELECT id, email FROM accounts WHERE email LIKE 'cliente%@x-nurse.test'",
    );
    const rows = accounts as { id: string; email: string }[];
    const byEmail = new Map(rows.map((row) => [row.email, row.id]));
    const main = byEmail.get('cliente@x-nurse.test');
    const quiet = byEmail.get('cliente-3@x-nurse.test');
    if (!main || !quiet) {
      return;
    }
    const first = randomUUID();
    const second = randomUUID();
    await owner.query(
      `INSERT INTO affiliates (id, account_id, code, created_at) VALUES
         (:first, :main, 'cliente-indica', now() - interval '40 days'),
         (:second, :quiet, 'treino-em-casa', now() - interval '10 days')`,
      {
        replacements: {
          first, second, main, quiet,
        },
      },
    );
    await owner.query(
      `INSERT INTO affiliate_clicks (id, affiliate_id, clicked_at)
       SELECT gen_random_uuid(), CASE WHEN n <= 18 THEN :first ELSE :second END::uuid,
              now() - (n || ' hours')::interval
         FROM generate_series(1, 25) AS n`,
      { replacements: { first, second } },
    );
    const referred = ['cliente-2@x-nurse.test', 'cliente-4@x-nurse.test', 'cliente-5@x-nurse.test']
      .map((email) => byEmail.get(email) ?? null);
    const states = ['pending', 'approved', 'rejected'];
    await referred.reduce(async (previous, account, index) => {
      await previous;
      await owner.query(
        `INSERT INTO affiliate_commissions (id, affiliate_id, referred_account_id, amount_cents,
           created_at, state, rejection_reason, decided_at)
         VALUES (:id, :first, :account, 2000, now() - (:days || ' days')::interval, :state,
           :reason, CASE WHEN :state = 'pending' THEN NULL ELSE now() END)`,
        {
          replacements: {
            id: randomUUID(),
            first,
            account,
            days: String(30 - index * 10),
            state: states[index],
            reason: states[index] === 'rejected' ? 'Cadastro repetido do mesmo e-mail' : null,
          },
        },
      );
    }, Promise.resolve());
    await owner.query(
      `INSERT INTO affiliate_payouts (id, affiliate_id, amount_cents, requested_at, state, paid_at,
         external_reference, decided_at) VALUES
         (:waiting, :first, 2000, now() - interval '2 days', 'requested', NULL, NULL, NULL),
         (:paid, :first, 4000, now() - interval '35 days', 'paid', now() - interval '33 days',
          'PIX-DEMO-0001', now() - interval '34 days')`,
      { replacements: { waiting: randomUUID(), paid: randomUUID(), first } },
    );
  }

  static async #feedback(owner: Database): Promise<void> {
    const [counted] = await owner.query('SELECT count(*)::int AS total FROM feedback');
    if ((counted as { total: number }[])[0]?.total !== 0) {
      return;
    }
    const [accounts] = await owner.query(
      `SELECT id, email FROM accounts WHERE email IN
         ('cliente@x-nurse.test', 'cliente-2@x-nurse.test', 'cliente-3@x-nurse.test')`,
    );
    const byEmail = new Map((accounts as { id: string; email: string }[])
      .map((row) => [row.email, row.id]));
    const [agents] = await owner.query(
      "SELECT id FROM operators WHERE email = 'suporte@x-nurse.test'",
    );
    const agentId = (agents as { id: string }[])[0]?.id ?? null;
    const entries = [
      ['cliente@x-nurse.test', 2, 'bug', 'O lembrete da dose das 8h não tocou hoje.', true, 'new', 1],
      ['cliente-2@x-nurse.test', 5, 'suggestion', 'Seria ótimo ver o estoque em gráfico.', true, 'read', 2],
      ['cliente-3@x-nurse.test', 4, 'usage', 'Como troco o fuso horário do grupo?', true, 'resolved', 3],
      ['cliente@x-nurse.test', null, 'other', 'Gostei muito do novo visual do app.', false, 'new', 4],
    ] as const;
    await entries.reduce(async (previous, entry) => {
      await previous;
      const [email, stars, category, message, contact, state, days] = entry;
      const accountId = byEmail.get(email);
      if (!accountId) {
        return;
      }
      const id = randomUUID();
      await owner.query(
        `INSERT INTO feedback (id, account_id, stars, category, message, allow_contact, state,
           sent_at, updated_at, handled_by)
         VALUES (:id, :accountId, :stars, :category, :message, :contact, :state,
           now() - make_interval(days => :days), now(), :handledBy)`,
        {
          replacements: {
            id,
            accountId,
            stars,
            category,
            message,
            contact,
            state,
            days,
            handledBy: state === 'new' ? null : agentId,
          },
        },
      );
      if (state === 'resolved' && agentId) {
        await owner.query(
          `INSERT INTO feedback_notes (id, feedback_id, operator_id, body, created_at)
           VALUES (:noteId, :id, :agentId, 'Respondido por e-mail com o passo a passo.', now())`,
          { replacements: { noteId: randomUUID(), id, agentId } },
        );
      }
    }, Promise.resolve());
  }

  async #person(
    database: Database,
    vault: HealthFieldVault,
    person: Person,
    foods: { id: string; grams: number }[],
  ): Promise<Pick<DemoReport, 'accounts' | 'items' | 'meals' | 'routines'>> {
    const { account, created } = await this.#account(database, person.email);
    requireSeedStep(account.memberId !== null, `seed: ${person.email} has no member.`);
    const customer: CustomerContext = {
      accountId: account.id,
      groupId: account.groupId,
      timeZone: account.timeZone,
      confirmationMode: account.confirmationMode,
      memberId: account.memberId,
      role: account.memberRole ?? 'owner',
    };
    const items = await this.#stock(database, vault, customer);
    const loggedMeals = await this.#nutrition(database, vault, account.id, person, foods);
    const routines = await this.#training(database, account.id, person.title);
    return {
      accounts: created,
      items,
      meals: loggedMeals,
      routines,
    };
  }

  async #account(
    database: Database,
    email: string,
  ): Promise<{ account: AccountRecord; created: number }> {
    const auth = new PostgresAuthStore(database);
    const existing = await auth.findAccountByEmail(email);
    if (existing?.emailConfirmedAt) {
      return { account: existing, created: 0 };
    }
    let captured = '';
    requireSeedStep(signer.sign() === '', 'seed: the demo does not mint an access token.');
    const signUp = new CustomerSignUp({
      store: auth,
      clock: this.#clock,
      ids: this.#ids,
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      access: signer,
      mailer: {
        sendConfirmation: async (_to, link) => { captured = link; },
        sendRecovery: async () => {},
        sendPasswordChangedNotice: async () => {},
      },
      links: { confirmation: (token) => token, recovery: (token) => token },
      logs: { write: () => {} },
      breached: this.#breached as never,
    });
    const registered = await signUp.register({
      email, password: UsageDemo.password, timeZone: zone,
    });
    requireSeedStep(
      registered.status === 'confirmation_required',
      `seed: ${email} was not created (${registered.status}).`,
    );
    requireSeedStep(
      await signUp.confirm(captured) === 'confirmed',
      `seed: ${email} was not confirmed.`,
    );
    const created = await auth.findAccountByEmail(email);
    requireSeedStep(created !== null, `seed: ${email} disappeared after confirmation.`);
    return { account: created, created: 1 };
  }

  async #stock(
    database: Database,
    vault: HealthFieldVault,
    customer: CustomerContext,
  ): Promise<number> {
    const catalog = new PostgresCatalogStore(database).publicView();
    const inventory = new InventoryKeeper(
      new PostgresInventoryStore(database),
      { publishedProduct: (slug) => catalog.publishedProduct(slug) },
      this.#clock,
      this.#ids,
      new PostgresScheduleStore(database, vault),
    );
    const owned = new Set((await inventory.list(customer, false)).map((item) => item.productId));
    let addedCount = 0;
    await stock.reduce(async (previous, item) => {
      await previous;
      const product = await catalog.publishedProduct(item.slug);
      if (product && owned.has(product.id)) {
        return;
      }
      const added = await inventory.add(customer, {
        productSlug: item.slug,
        quantityMode: 'mass',
        totalMg: item.totalMg,
        needsReconstitution: item.peptide,
      });
      requireSeedStep(added.status === 'ok', `seed: ${item.slug} was not stocked (${added.status}).`);
      const opened = item.peptide
        ? await inventory.reconstitute(customer, added.value.id, { volumeMl: 2 })
        : await inventory.open(customer, added.value.id);
      requireSeedStep(
        opened.status === 'ok',
        `seed: ${item.slug} was not opened (${opened.status}).`,
      );
      addedCount += 1;
    }, Promise.resolve());
    return addedCount;
  }

  async #nutrition(
    database: Database,
    vault: HealthFieldVault,
    accountId: string,
    person: Person,
    foods: { id: string; grams: number }[],
  ): Promise<number> {
    const nutrition = new NutritionMember({
      profiles: new PostgresProfileStore(database, vault, this.#clock),
      settings: new PostgresNutritionSettingsStore(database),
      measurements: new PostgresMeasurementStore(database),
      weights: new PostgresWeightStore(database),
    });
    const saved = await nutrition.profile(accountId);
    if (saved.heightCm === null) {
      await nutrition.saveProfile(accountId, {
        biologicalSex: person.sex,
        birthDay: person.birth,
        heightCm: person.height,
        activity: person.activity,
      });
      const settings = await nutrition.updateSettings(accountId, { goal: person.goal });
      requireSeedStep(settings.status === 'ok', `seed: ${person.email} nutrition settings were refused.`);
      await new PostgresWeightStore(database).upsert(
        accountId,
        UsageDemo.#day(this.#clock.now()),
        person.weight,
        this.#clock.now(),
      );
    }
    const entries = new PostgresDiaryStore(database);
    const diary = new LogDiaryEntry(new PostgresFoodStore(database).memberReader(), entries);
    const today = UsageDemo.#day(this.#clock.now());
    const logged = await entries.list(accountId, today);
    if (logged.length > 0) {
      return 0;
    }
    let loggedCount = 0;
    await foods.reduce(async (previous, food) => {
      await previous;
      const result = await diary.log({
        memberId: accountId,
        localDay: today,
        foodId: food.id,
        quantity: food.grams,
        unit: 'g' as PortionUnit,
      });
      requireSeedStep(result.status === 'ok', `seed: a demo meal was not logged (${result.status}).`);
      loggedCount += 1;
    }, Promise.resolve());
    return loggedCount;
  }

  async #training(
    database: Database,
    accountId: string,
    title: string,
  ): Promise<number> {
    const programs = new StartProgram(
      new PostgresProgramStore(database),
      new PostgresRoutineStore(database),
      this.#clock,
      this.#ids,
    );
    const existing = await programs.routines(accountId);
    if (existing.length > 0) {
      return 0;
    }
    const built = await programs.build(accountId, { title, days: trainingDays });
    requireSeedStep(built.status === 'ok', `seed: the training plan was not saved (${built.status}).`);
    return 1;
  }

  static #day(at: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(at);
  }

  static #keys(raw: string): Record<string, Buffer> {
    const text = raw.trim();
    if (!text) {
      throw new Error('seed: HEALTH_FIELD_KEYS is required to seal the demo profiles.');
    }
    const keys: Record<string, Buffer> = {};
    text.split(',').forEach((entry) => {
      const separator = entry.lastIndexOf(':');
      const id = entry.slice(0, separator).trim();
      const key = Buffer.from(entry.slice(separator + 1).trim(), 'base64');
      requireSeedStep(
        /^[a-z0-9][a-z0-9_-]{0,31}$/u.test(id) && key.length === 32 && !keys[id],
        'seed: HEALTH_FIELD_KEYS must be keyId:base64 of 32 bytes.',
      );
      keys[id] = key;
    });
    return keys;
  }
}
