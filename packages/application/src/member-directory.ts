import type { CustomerContext } from './inventory-ports';
import type {
  AcceptOutcome, InvitationAcceptor, MemberRecord, MemberStore,
} from './member-ports';
import type {
  Clock, IdSource, MemberRole, TokenCodec,
} from './ports';

export type MemberInput = {
  name: string;
  role: Exclude<MemberRole, 'owner'>;
  notes?: string | undefined;
  active?: boolean | undefined;
};

export type MemberResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'refused'; code: 'not_invitable' | Exclude<AcceptOutcome, 'accepted'> };

/** An invitation lives 7 days (decision 0011). */
const invitationMs = 7 * 24 * 60 * 60 * 1000;

/**
 * The group's members and the single-use invitation (001/FR-004, AC-004.1, decision 0011). The
 * API lets only the owner reach the member admin; accepting is open to any signed-in account.
 */
export default class MemberDirectory {
  readonly #store: MemberStore;

  readonly #acceptor: InvitationAcceptor;

  readonly #tokens: TokenCodec;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  constructor(
    store: MemberStore,
    acceptor: InvitationAcceptor,
    tokens: TokenCodec,
    clock: Clock,
    ids: IdSource,
  ) {
    this.#store = store;
    this.#acceptor = acceptor;
    this.#tokens = tokens;
    this.#clock = clock;
    this.#ids = ids;
  }

  members(customer: CustomerContext): Promise<MemberRecord[]> {
    return this.#store.members(customer.groupId);
  }

  async add(customer: CustomerContext, input: MemberInput): Promise<MemberResult<MemberRecord>> {
    const checked = MemberDirectory.#check(input);
    if (checked.status !== 'ok') {
      return checked;
    }
    const row = { id: this.#ids.next(), ...checked.value };
    await this.#store.insert(customer.groupId, row);
    return { status: 'ok', value: { ...row, email: null } };
  }

  /** Changes a member. The owner keeps the owner role and stays active. */
  async change(
    customer: CustomerContext,
    id: string,
    input: MemberInput,
  ): Promise<MemberResult<MemberRecord>> {
    const current = await this.#store.member(customer.groupId, id);
    if (!current) {
      return { status: 'not_found' };
    }
    const checked = MemberDirectory.#check(input);
    if (checked.status !== 'ok') {
      return checked;
    }
    const owner = current.role === 'owner';
    const row = {
      id,
      ...checked.value,
      role: owner ? current.role : checked.value.role,
      active: owner ? true : checked.value.active,
    };
    await this.#store.update(customer.groupId, row);
    return { status: 'ok', value: { ...row, email: current.email } };
  }

  /**
   * A single-use invitation for an active member without an account. The token is returned once;
   * only its hash is stored.
   */
  async invite(
    customer: CustomerContext,
    memberId: string,
  ): Promise<MemberResult<{ token: string; expiresAt: Date }>> {
    const member = await this.#store.member(customer.groupId, memberId);
    if (!member) {
      return { status: 'not_found' };
    }
    if (member.role === 'owner' || member.email !== null || !member.active) {
      return { status: 'refused', code: 'not_invitable' };
    }
    const token = this.#tokens.newToken();
    const createdAt = this.#clock.now();
    const expiresAt = new Date(createdAt.getTime() + invitationMs);
    await this.#store.invite(customer.groupId, {
      id: this.#ids.next(),
      memberId,
      tokenHash: this.#tokens.hash(token),
      createdAt,
      expiresAt,
    });
    return { status: 'ok', value: { token, expiresAt } };
  }

  /** Links the member to the signed-in account and moves the account into the group. */
  async accept(accountId: string, token: string): Promise<MemberResult<null>> {
    const outcome = await this.#acceptor.accept(
      this.#tokens.hash(token),
      accountId,
      this.#clock.now(),
    );
    return outcome === 'accepted'
      ? { status: 'ok', value: null }
      : { status: 'refused', code: outcome };
  }

  static #check(input: MemberInput):
  | { status: 'ok'; value: Omit<MemberRecord, 'id' | 'email'> }
  | { status: 'invalid'; fields: string[] } {
    const name = input.name.trim();
    const notes = (input.notes ?? '').trim();
    const fields = [
      ...(name.length < 1 || name.length > 80 ? ['name'] : []),
      ...(notes.length > 500 ? ['notes'] : []),
    ];
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    return {
      status: 'ok',
      value: {
        name, role: input.role, notes, active: input.active ?? true,
      },
    };
  }
}
