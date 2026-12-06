import {
  ruleErrorMessage,
  validationErrorMessage,
  type Locale,
  type RuleCode,
} from '@x-nurse/i18n';

export type RuleError = {
  code: string;
  message: string;
  fields: string[];
};

export type RuleResult<T> =
  | { status: 'rejected'; error: RuleError }
  | { status: 'accepted'; value: T };

export type Save<T> = (row: T) => Promise<void>;

const openCycleStates = ['draft', 'active', 'paused'];
const blockedItemStates = ['empty', 'discarded', 'expired', 'sealed', 'finished'];
const weekdayFrequencies = ['weekly', 'every two weeks'];
const newsFields = ['title', 'date', 'source', 'summary', 'destination'];

function reject(locale: Locale, code: RuleCode, fields: string[]): RuleResult<never> {
  return {
    status: 'rejected',
    error: {
      code,
      message: ruleErrorMessage(locale, code),
      fields,
    },
  };
}

function invalid(locale: Locale, fields: string[]): RuleResult<never> {
  return {
    status: 'rejected',
    error: {
      code: 'validation_failed',
      message: validationErrorMessage(locale),
      fields,
    },
  };
}

export type CyclePath = 'protocol' | 'ad-hoc' | 'duplicate';

export type OpenCycle = {
  substanceId: string;
  memberId: string;
  state: string;
  path: CyclePath;
};

export type CycleStart = { substanceId: string; memberId: string; path: CyclePath };

/** One open cycle per member and substance, whatever path opens it (001/FR-013). */
export class CycleGuard {
  readonly #save: Save<OpenCycle>;

  constructor(save: Save<OpenCycle>) {
    this.#save = save;
  }

  async start(
    existing: OpenCycle | null,
    input: CycleStart,
    locale: Locale,
  ): Promise<RuleResult<OpenCycle>> {
    const sameMember = existing?.substanceId === input.substanceId
      && existing.memberId === input.memberId;
    if (existing && sameMember && openCycleStates.includes(existing.state)) {
      return reject(locale, 'cycle_already_open', ['substanceId']);
    }
    const row = { ...input, state: 'draft' };
    await this.#save(row);
    return { status: 'accepted', value: row };
  }
}

function frequencyNeedsWeekday(frequency: string): boolean {
  if (weekdayFrequencies.includes(frequency)) {
    return true;
  }
  return /^[2-6] times per week$/u.test(frequency);
}

export async function scheduleFrequency(
  input: { frequency: string; weekdays: string[] },
  save: Save<{ frequency: string; weekdays: string[] }>,
  locale: Locale,
): Promise<RuleResult<{ frequency: string; weekdays: string[] }>> {
  if (frequencyNeedsWeekday(input.frequency) && input.weekdays.length === 0) {
    return reject(locale, 'weekday_required', ['weekdays']);
  }
  await save(input);
  return { status: 'accepted', value: input };
}

export async function scheduleItem(
  input: { itemId: string; state: string },
  save: Save<{ itemId: string }>,
  locale: Locale,
): Promise<RuleResult<{ itemId: string }>> {
  if (blockedItemStates.includes(input.state)) {
    return reject(locale, 'item_not_dispensable', ['itemId']);
  }
  const row = { itemId: input.itemId };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function confirmWithStock(
  input: { doseId: string; remaining: number; quantity: number },
  save: Save<{ doseId: string; quantity: number }>,
  locale: Locale,
): Promise<RuleResult<{ doseId: string; quantity: number }>> {
  if (input.quantity < 0) {
    return invalid(locale, ['quantity']);
  }
  if (input.quantity > input.remaining) {
    return reject(locale, 'insufficient_stock', ['quantity']);
  }
  const row = { doseId: input.doseId, quantity: input.quantity };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function undoConfirmation(
  entry: { doseId: string } | null,
  save: Save<{ doseId: string; state: 'pending' }>,
  locale: Locale,
): Promise<RuleResult<{ doseId: string; state: 'pending' }>> {
  if (!entry) {
    return reject(locale, 'missing_entry', ['doseId']);
  }
  const row = { doseId: entry.doseId, state: 'pending' as const };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function acceptInvitation(
  invitation: { id: string; status: string },
  member: { memberId: string; accountId: string },
  save: Save<{ invitationId: string; memberId: string; accountId: string }>,
  locale: Locale,
): Promise<RuleResult<{ invitationId: string; memberId: string; accountId: string }>> {
  if (invitation.status === 'used' || invitation.status === 'revoked') {
    return reject(locale, 'invitation_closed', ['invitationId']);
  }
  const row = {
    invitationId: invitation.id,
    memberId: member.memberId,
    accountId: member.accountId,
  };
  await save(row);
  return { status: 'accepted', value: row };
}

export type PublicProtocol = {
  name: string;
  substances: string[];
  doses: string[];
  times: string[];
};

export function openSharedLink(
  link: PublicProtocol & {
    revoked: boolean;
    stock?: unknown;
    healthNotes?: unknown;
    progress?: unknown;
  },
  locale: Locale,
): RuleResult<PublicProtocol> {
  if (link.revoked) {
    return reject(locale, 'link_revoked', ['token']);
  }
  return {
    status: 'accepted',
    value: {
      name: link.name,
      substances: link.substances,
      doses: link.doses,
      times: link.times,
    },
  };
}

export type ProfileInput = {
  weight: number;
  goals: string;
  healthNotes: string;
};

export async function saveProfile(
  input: ProfileInput,
  save: Save<ProfileInput>,
  locale: Locale,
): Promise<RuleResult<ProfileInput>> {
  if (input.weight > 700) {
    return invalid(locale, ['weight']);
  }
  if (input.goals.length > 500) {
    return invalid(locale, ['goals']);
  }
  if (input.healthNotes.length > 1000) {
    return invalid(locale, ['healthNotes']);
  }
  await save(input);
  return { status: 'accepted', value: input };
}

export async function reconstituteDiluent(
  input: { itemId: string; volume: number },
  save: Save<{ itemId: string; volume: number }>,
  locale: Locale,
): Promise<RuleResult<{ itemId: string; volume: number }>> {
  if (input.volume <= 0) {
    return invalid(locale, ['diluentVolume']);
  }
  await save(input);
  return { status: 'accepted', value: input };
}

export function acceptQuantity(raw: string, locale: Locale): RuleResult<number> {
  const normalized = raw.trim().replace(',', '.');
  const value = Number(normalized);
  if (raw.trim() === '' || !Number.isFinite(value) || value < 0) {
    return invalid(locale, ['dose']);
  }
  return { status: 'accepted', value };
}

export function setRemaining(locale: Locale): RuleResult<never> {
  return reject(locale, 'remaining_is_derived', ['remaining']);
}

export async function changeMemberResource(
  input: { actorId: string; ownerId: string; kind: 'dose' | 'progress'; resourceId: string },
  save: Save<{ resourceId: string; kind: 'dose' | 'progress' }>,
  locale: Locale,
): Promise<RuleResult<{ resourceId: string; kind: 'dose' | 'progress' }>> {
  if (input.actorId !== input.ownerId) {
    return reject(locale, 'outside_member', ['memberId']);
  }
  const row = { resourceId: input.resourceId, kind: input.kind };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function saveProposal(
  input: { kind: 'text' | 'label' | 'lab'; confirmed: boolean; recommendation?: string },
  save: Save<{ kind: 'text' | 'label' | 'lab' }>,
  locale: Locale,
): Promise<RuleResult<{ kind: 'text' | 'label' | 'lab' }>> {
  if (!input.confirmed) {
    return reject(locale, 'proposal_unconfirmed', []);
  }
  if (input.recommendation) {
    return reject(locale, 'recommendation_refused', ['recommendation']);
  }
  const row = { kind: input.kind };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function publishNews(
  input: Record<string, string>,
  save: Save<Record<string, string>>,
  locale: Locale,
): Promise<RuleResult<Record<string, string>>> {
  const extra = Object.keys(input).filter((key) => !newsFields.includes(key));
  if (extra.length > 0) {
    return reject(locale, 'news_fields', extra);
  }
  const missing = newsFields.filter((field) => !input[field]);
  if (missing.length > 0) {
    return invalid(locale, missing);
  }
  const row = newsFields.reduce<Record<string, string>>((acc, field) => {
    const value = input[field];
    return value === undefined ? acc : { ...acc, [field]: value };
  }, {});
  await save(row);
  return { status: 'accepted', value: row };
}

export function applyCoupon(locale: Locale): RuleResult<never> {
  return reject(locale, 'coupon_refused', ['coupon']);
}

export function openCheckout(locale: Locale): RuleResult<never> {
  return reject(locale, 'checkout_refused', []);
}

export async function recordInventoryItem(
  input: { name: string; remaining?: number },
  save: Save<{ name: string }>,
  locale: Locale,
): Promise<RuleResult<{ name: string }>> {
  if (input.remaining !== undefined) {
    return reject(locale, 'remaining_is_derived', ['remaining']);
  }
  const row = { name: input.name };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function attachProgressPhoto(
  input: { weight: number; photo: string; nextWeight?: number },
  save: Save<{ weight: number; photo: string }>,
): Promise<RuleResult<{ weight: number; photo: string }>> {
  const row = { weight: input.weight, photo: input.photo };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function editLinkedItem(
  input: { nickname: string; reactivate?: boolean },
  save: Save<{ nickname: string; protocolState: 'completed' }>,
): Promise<RuleResult<{ nickname: string; protocolState: 'completed' }>> {
  const row = { nickname: input.nickname, protocolState: 'completed' as const };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function rejectPendingDose(
  input: { doseId: string },
  save: Save<{ doseId: string; state: 'rejected'; deducted: 0 }>,
): Promise<RuleResult<{ doseId: string; state: 'rejected'; deducted: 0 }>> {
  const row = { doseId: input.doseId, state: 'rejected' as const, deducted: 0 as const };
  await save(row);
  return { status: 'accepted', value: row };
}

export async function discardItem(
  input: { itemId: string; history: string[]; deleteHistory?: boolean },
  save: Save<{ itemId: string; state: 'discarded'; history: string[] }>,
): Promise<RuleResult<{ itemId: string; state: 'discarded'; history: string[] }>> {
  const row = { itemId: input.itemId, state: 'discarded' as const, history: input.history };
  await save(row);
  return { status: 'accepted', value: row };
}
