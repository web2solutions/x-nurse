import {
  MemberDirectory, ProfessionalAccounts,
  type AccountRecord, type CustomerContext, type MemberInput,
} from '@x-nurse/application';
import {
  ArgonHasher, PostgresAuthStore, PostgresMemberStore, PostgresProfessionalStore, RandomTokens,
  type SystemClock, type UuidSource,
} from '@x-nurse/adapters';

type Database = ConstructorParameters<typeof PostgresAuthStore>[0];

type AccountOf = (email: string) => Promise<AccountRecord>;

/** The family of cliente-4@: every role a member can sign in with (001/FR-004). */
export const demoFamily: readonly { email: string; name: string; role: MemberInput['role'] }[] = [
  { email: 'parceiro@x-nurse.test', name: 'Parceiro', role: 'partner' },
  { email: 'dependente@x-nurse.test', name: 'Dependente', role: 'dependent' },
  { email: 'filho@x-nurse.test', name: 'Filho', role: 'child' },
];

const familyOwner = 'cliente-4@x-nurse.test';

/** One approved professional per kind, and one that still waits for the check (021/FR-021). */
export const demoProfessionals: readonly {
  email: string; name: string; kind: string; council: string; approved: boolean;
}[] = [
  ['medico', 'Médico de demonstração', 'physician', 'CRM', true],
  ['nutrologo', 'Nutrólogo de demonstração', 'nutrologist', 'CRM', true],
  ['nutricionista', 'Nutricionista de demonstração', 'nutritionist', 'CRN', true],
  ['treinador', 'Treinador de demonstração', 'personal-trainer', 'CREF', true],
  ['profissional-pendente', 'Profissional em análise', 'nutritionist', 'CRN', false],
].map(([user, name, kind, council, approved]) => ({
  email: `${String(user)}@x-nurse.test`,
  name: String(name),
  kind: String(kind),
  council: String(council),
  approved: approved === true,
}));

/**
 * The account types that the twelve customers and the operators do not cover (006/FR-023): the
 * members of a family, and the professionals. They pass through the product's own services. A
 * second run leaves what is already in place.
 */
export default class AccountTypesDemo {
  readonly #breached: { isBreached(password: string): boolean };

  readonly #clock: SystemClock;

  readonly #ids: UuidSource;

  readonly #tokens = new RandomTokens();

  constructor(
    breached: { isBreached(password: string): boolean },
    clock: SystemClock,
    ids: UuidSource,
  ) {
    this.#breached = breached;
    this.#clock = clock;
    this.#ids = ids;
  }

  /** Without the migration owner there is no operator, so the professionals wait for the check. */
  async professionals(
    database: Database,
    owner: Database | null,
    password: string,
  ): Promise<void> {
    const operatorId = owner === null ? null : await AccountTypesDemo.#support(owner);
    const store = new PostgresProfessionalStore(database);
    await demoProfessionals.reduce(async (previous, professional) => {
      await previous;
      await this.#professional(store, password, professional);
      const found = await store.findByEmail(professional.email);
      if (professional.approved && operatorId !== null && found !== null) {
        await store.decide(found.id, {
          status: 'approved',
          from: ['pending'],
          reason: null,
          operatorId,
          now: this.#clock.now(),
          checked: null,
        });
      }
    }, Promise.resolve());
  }

  static async #support(owner: Database): Promise<string | null> {
    const [rows] = await owner.query("SELECT id FROM operators WHERE email = 'suporte@x-nurse.test'");
    return (rows as { id: string }[])[0]?.id ?? null;
  }

  async family(database: Database, accountOf: AccountOf): Promise<void> {
    const owner = await accountOf(familyOwner);
    if (owner.memberId === null) {
      throw new Error(`seed: ${familyOwner} has no member.`);
    }
    const customer: CustomerContext = {
      accountId: owner.id,
      groupId: owner.groupId,
      timeZone: owner.timeZone,
      confirmationMode: owner.confirmationMode,
      memberId: owner.memberId,
      role: 'owner',
    };
    const store = new PostgresMemberStore(database);
    const directory = new MemberDirectory(store, store, this.#tokens, this.#clock, this.#ids);
    await demoFamily.reduce(async (previous, person) => {
      await previous;
      const account = await accountOf(person.email);
      if (account.groupId === owner.groupId) {
        return;
      }
      const members = await directory.members(customer);
      // A run that stopped before the invitation was accepted left the member without an account.
      const waiting = members.find((one) => one.name === person.name && one.email === null);
      const memberId = waiting?.id ?? await AccountTypesDemo.#add(directory, customer, person);
      const invited = await directory.invite(customer, memberId);
      const accepted = invited.status === 'ok'
        ? await directory.accept(account.id, invited.value.token)
        : invited;
      if (accepted.status !== 'ok') {
        throw new Error(`seed: ${person.email} did not join its group (${accepted.status}).`);
      }
    }, Promise.resolve());
  }

  static async #add(
    directory: MemberDirectory,
    customer: CustomerContext,
    person: { name: string; role: MemberInput['role'] },
  ): Promise<string> {
    const added = await directory.add(customer, { name: person.name, role: person.role });
    if (added.status !== 'ok') {
      throw new Error(`seed: ${person.name} was not added (${added.status}).`);
    }
    return added.value.id;
  }

  async #professional(
    store: PostgresProfessionalStore,
    password: string,
    professional: (typeof demoProfessionals)[number],
  ): Promise<void> {
    if (await store.findByEmail(professional.email)) {
      return;
    }
    let token = '';
    const accounts = new ProfessionalAccounts({
      directory: store,
      mailer: {
        sendProfessionalPasswordLink: async (_to, link) => { token = link; },
        sendProfessionalEmailInUse: async () => {},
        sendSecondFactorNotice: async () => {},
      },
      passwordLink: (created) => created,
      tokens: this.#tokens,
      ids: this.#ids,
      clock: this.#clock,
      hasher: new ArgonHasher(),
      breached: this.#breached,
      logs: { write: () => {} },
      saveAudit: async () => {},
    });
    await accounts.register({
      email: professional.email,
      name: professional.name,
      kind: professional.kind,
      country: 'BR',
      authority: professional.council,
      council: professional.council,
      region: 'SP',
      registration: '000000',
    });
    const saved = await accounts.setPassword(token, password);
    if (saved !== 'saved') {
      throw new Error(`seed: ${professional.email} got no password (${saved}).`);
    }
  }
}
