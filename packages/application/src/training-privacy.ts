import { defaultPreferences } from './training-preferences';
import type {
  FeedStore,
  FollowRecord,
  PostRecord,
  RoutineRecord,
  RoutineStore,
  TrainingSessionRecord,
  SessionStore,
  TrainingPreferencesRecord,
  TrainingPreferencesStore,
} from './training-ports';

export type TrainingExport = {
  routines: RoutineRecord[];
  sessions: TrainingSessionRecord[];
  preferences: TrainingPreferencesRecord | null;
  follows: FollowRecord[];
  posts: PostRecord[];
};

/**
 * The privacy guards of 007/FR-011: member-scoped reads, the owner share flag off by default
 * and turned only by the member, an owner read that carries no values and no count while off,
 * export and deletion of every training row, and no log for a member without an account.
 */
export default class TrainingPrivacy {
  readonly #routines: RoutineStore;

  readonly #sessions: SessionStore;

  readonly #preferences: TrainingPreferencesStore;

  readonly #feed: FeedStore;

  constructor(
    routines: RoutineStore,
    sessions: SessionStore,
    preferences: TrainingPreferencesStore,
    feed: FeedStore,
  ) {
    this.#routines = routines;
    this.#sessions = sessions;
    this.#preferences = preferences;
    this.#feed = feed;
  }

  /** The member's own sessions; the member is the only default reader. */
  async memberSessions(memberId: string): Promise<TrainingSessionRecord[]> {
    return this.#sessions.allSessions(memberId);
  }

  /** Turns the owner share on or off; only the member can (AC-011.3). */
  async setShare(
    callerId: string,
    on: boolean,
    memberId?: string,
  ): Promise<{ status: 'ok'; value: { shareWithOwner: boolean } } | { status: 'denied' }> {
    const target = memberId ?? callerId;
    if (target !== callerId) {
      return { status: 'denied' };
    }
    const current = await this.#preferences.read(callerId) ?? defaultPreferences(callerId);
    await this.#preferences.save({ ...current, shareWithOwner: on });
    return { status: 'ok', value: { shareWithOwner: on } };
  }

  async share(memberId: string): Promise<{ shareWithOwner: boolean }> {
    const current = await this.#preferences.read(memberId);
    return { shareWithOwner: current?.shareWithOwner ?? false };
  }

  /**
   * The group owner reading a member's sessions: denied while the share is off, and the denial
   * carries no session values and no count (AC-011.2). The route calls this only after proving
   * the caller owns the member's group.
   */
  async ownerSessions(
    ownerId: string,
    memberId: string,
  ): Promise<{ status: 'ok'; value: TrainingSessionRecord[] } | { status: 'denied' }> {
    const current = await this.#preferences.read(memberId);
    if (!current?.shareWithOwner) {
      return { status: 'denied' };
    }
    return { status: 'ok', value: await this.#sessions.allSessions(memberId) };
  }

  /** A member without an account has no training log; nobody creates one (AC-011.4). */
  static async createForDependent(): Promise<{ status: 'denied' }> {
    return { status: 'denied' };
  }

  /** Every training record of the member, for the export of 001/FR-049 and 002/FR-031. */
  async exportData(memberId: string): Promise<TrainingExport> {
    return {
      routines: await this.#routines.list(memberId),
      sessions: await this.#sessions.allSessions(memberId),
      preferences: await this.#preferences.read(memberId),
      follows: await this.#feed.followsOfMember(memberId),
      posts: await this.#feed.postsOf(memberId),
    };
  }

  /** Deletes only this member's training rows (AC-011.5, AC-011.7). */
  async deleteMemberData(memberId: string): Promise<void> {
    await this.#feed.deleteMember(memberId);
    await this.#sessions.deleteAll(memberId);
    await this.#routines.deleteAll(memberId);
    await this.#preferences.delete(memberId);
  }
}
