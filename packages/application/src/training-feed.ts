import type AttemptLimits from './attempt-limits';
import type { Clock, IdSource } from './ports';
import { defaultPreferences } from './training-preferences';
import type {
  CommentRecord,
  FeedStore,
  FollowRecord,
  PostLine,
  PostRecord,
  SessionStore,
  TrainingPreferencesStore,
} from './training-ports';

export type Denied = { status: 'denied' };

export type FollowResult =
  | { status: 'ok'; value: FollowRecord }
  | Denied
  | { status: 'rate_limited' };

export type CommentView = CommentRecord & { html: string };

export type PostView = {
  post: PostRecord;
  comments: CommentView[];
  reacted: boolean;
};

export type PostResult =
  | { status: 'ok'; value: PostView }
  | Denied;

export type CommentResult =
  | { status: 'ok'; value: CommentView }
  | Denied
  | { status: 'invalid'; fields: string[] }
  | { status: 'rate_limited' };

const denied: Denied = { status: 'denied' };

/** Escaped for HTML contexts; the stored body stays plain text (007/FR-008, AC-008.10). */
export function escapeText(body: string): string {
  return body
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

/**
 * The session feed (007/FR-008): a published post carries no load, rest, plates, RPE, meal, or
 * measurement; only accepted followers see posts, comments, and reactions; a follow starts
 * pending from the author's current code; rejection or revocation blocks that account on every
 * code until the author lifts the block; there is no member search and no leaderboard.
 */
export default class TrainingFeed {
  readonly #feed: FeedStore;

  readonly #sessions: SessionStore;

  readonly #preferences: TrainingPreferencesStore;

  readonly #attempts: AttemptLimits;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #newCode: () => string;

  constructor(
    feed: FeedStore,
    sessions: SessionStore,
    preferences: TrainingPreferencesStore,
    attempts: AttemptLimits,
    clock: Clock,
    ids: IdSource,
    newCode: () => string,
  ) {
    this.#feed = feed;
    this.#sessions = sessions;
    this.#preferences = preferences;
    this.#attempts = attempts;
    this.#clock = clock;
    this.#ids = ids;
    this.#newCode = newCode;
  }

  /** Issues a new follow code; the earlier ones stop working (AC-008.8). */
  async issueCode(memberId: string): Promise<string> {
    const current = await this.#preferences.read(memberId) ?? defaultPreferences(memberId);
    const followCode = this.#newCode();
    await this.#preferences.save({ ...current, followCode });
    return followCode;
  }

  /** A follow request from a code (AC-008.11, AC-008.12); an unknown code is a plain denial. */
  async request(followerId: string, code: string): Promise<FollowResult> {
    if (!await this.#attempts.allow('follow_request', followerId)) {
      return { status: 'rate_limited' };
    }
    const trimmed = code.trim();
    if (trimmed === '') {
      return denied;
    }
    const authorId = await this.#preferences.memberByFollowCode(trimmed);
    if (!authorId || authorId === followerId) {
      return denied;
    }
    const existing = await this.#feed.follow(authorId, followerId);
    if (existing?.blockedAt) {
      return denied;
    }
    if (existing && (existing.status === 'accepted' || existing.status === 'pending')) {
      return { status: 'ok', value: existing };
    }
    const follow: FollowRecord = {
      id: existing?.id ?? this.#ids.next(),
      authorId,
      followerId,
      status: 'pending',
      blockedAt: null,
      createdAt: this.#clock.now(),
    };
    await this.#feed.saveFollow(follow);
    return { status: 'ok', value: follow };
  }

  /** The author answers a pending request; a rejection blocks the account (AC-008.8). */
  async answer(
    authorId: string,
    followId: string,
    verdict: 'accepted' | 'rejected',
  ): Promise<{ status: 'ok'; value: FollowRecord } | { status: 'not_found' }> {
    const follows = await this.#feed.followsOf(authorId);
    const found = follows.find((follow) => follow.id === followId);
    if (!found || found.status !== 'pending') {
      return { status: 'not_found' };
    }
    const answered: FollowRecord = {
      ...found,
      status: verdict,
      blockedAt: verdict === 'rejected' ? this.#clock.now() : null,
    };
    await this.#feed.saveFollow(answered);
    return { status: 'ok', value: answered };
  }

  /** Revoking an accepted follower removes access and blocks the account (AC-008.6, AC-008.8). */
  async revoke(authorId: string, followerId: string): Promise<{ status: 'ok' } | { status: 'not_found' }> {
    const found = await this.#feed.follow(authorId, followerId);
    if (!found || found.status !== 'accepted') {
      return { status: 'not_found' };
    }
    await this.#feed.saveFollow({ ...found, status: 'revoked', blockedAt: this.#clock.now() });
    return { status: 'ok' };
  }

  /** The follower withdraws; access ends immediately, without a block (FR-008). */
  async withdraw(followerId: string, authorId: string): Promise<{ status: 'ok' } | { status: 'not_found' }> {
    const found = await this.#feed.follow(authorId, followerId);
    if (!found || (found.status !== 'accepted' && found.status !== 'pending')) {
      return { status: 'not_found' };
    }
    await this.#feed.saveFollow({ ...found, status: 'withdrawn', blockedAt: null });
    return { status: 'ok' };
  }

  /** Lifts the block of one account; only the current code works after that (AC-008.13). */
  async liftBlock(authorId: string, followerId: string): Promise<{ status: 'ok' } | { status: 'not_found' }> {
    const found = await this.#feed.follow(authorId, followerId);
    if (!found) {
      return { status: 'not_found' };
    }
    await this.#feed.saveFollow({ ...found, blockedAt: null });
    return { status: 'ok' };
  }

  async followsOf(authorId: string): Promise<FollowRecord[]> {
    return this.#feed.followsOf(authorId);
  }

  /** Both directions of the member's follow rows, for the social screen and the export. */
  async followsOfMember(memberId: string): Promise<FollowRecord[]> {
    return this.#feed.followsOfMember(memberId);
  }

  /** Publishes one completed session, without the health numbers (AC-008.1). */
  async publish(
    memberId: string,
    sessionId: string,
  ): Promise<{ status: 'ok'; value: PostRecord } | { status: 'not_found' } | { status: 'conflict' }> {
    const session = await this.#sessions.find(memberId, sessionId);
    if (!session || session.status !== 'completed') {
      return { status: 'not_found' };
    }
    if (await this.#feed.postBySession(sessionId)) {
      return { status: 'conflict' };
    }
    const lines: PostLine[] = [];
    session.sets.forEach((set) => {
      const line = lines.find((candidate) => candidate.exerciseName === set.exerciseName);
      if (line) {
        line.setCount += 1;
        line.reps.push(set.reps);
      } else {
        lines.push({ exerciseName: set.exerciseName, setCount: 1, reps: [set.reps] });
      }
    });
    const post: PostRecord = {
      id: this.#ids.next(),
      authorId: memberId,
      sessionId,
      localDay: session.localDay,
      routineTitle: session.routineTitle,
      lines,
      publishedAt: this.#clock.now(),
      withdrawnAt: null,
    };
    await this.#feed.savePost(post);
    return { status: 'ok', value: post };
  }

  /** Withdraws a post with its comments and reactions (FR-008). */
  async withdrawPost(memberId: string, postId: string): Promise<{ status: 'ok' } | { status: 'not_found' }> {
    const post = await this.#feed.post(postId);
    if (!post || post.authorId !== memberId || post.withdrawnAt !== null) {
      return { status: 'not_found' };
    }
    await this.#feed.savePost({ ...post, withdrawnAt: this.#clock.now() });
    const comments = await this.#feed.comments(postId);
    await Promise.all(comments.map((comment) => this.#feed.deleteComment(comment.id)));
    await this.#feed.deleteReactionsOf(postId);
    return { status: 'ok' };
  }

  /** The author's posts; a caller without an accepted follow is denied (AC-008.2). */
  async feed(memberId: string, authorId: string): Promise<{ status: 'ok'; value: PostRecord[] } | Denied> {
    if (memberId !== authorId && !await this.#accepted(authorId, memberId)) {
      return denied;
    }
    return { status: 'ok', value: await this.#feed.postsOf(authorId) };
  }

  /** One post with its comments and whether the caller reacted; never a count (AC-008.4). */
  async post(memberId: string, postId: string): Promise<PostResult> {
    const post = await this.#feed.post(postId);
    if (!post || post.withdrawnAt !== null) {
      return denied;
    }
    if (post.authorId !== memberId && !await this.#accepted(post.authorId, memberId)) {
      return denied;
    }
    const comments = await this.#feed.comments(postId);
    const reaction = await this.#feed.reaction(postId, memberId);
    return {
      status: 'ok',
      value: {
        post,
        comments: comments.map((comment) => ({ ...comment, html: escapeText(comment.body) })),
        reacted: reaction !== null,
      },
    };
  }

  /** A plain-text comment of 1 to 280 characters after trimming (AC-008.3, AC-008.9). */
  async comment(memberId: string, postId: string, body: string): Promise<CommentResult> {
    const post = await this.#feed.post(postId);
    if (!post || post.withdrawnAt !== null) {
      return denied;
    }
    if (post.authorId !== memberId && !await this.#accepted(post.authorId, memberId)) {
      return denied;
    }
    const trimmed = body.trim();
    if (trimmed.length === 0 || trimmed.length > 280) {
      return { status: 'invalid', fields: ['body'] };
    }
    if (!await this.#attempts.allow('comment', memberId)) {
      return { status: 'rate_limited' };
    }
    const comment: CommentRecord = {
      id: this.#ids.next(),
      postId,
      authorId: memberId,
      body: trimmed,
      createdAt: this.#clock.now(),
    };
    await this.#feed.saveComment(comment);
    return { status: 'ok', value: { ...comment, html: escapeText(trimmed) } };
  }

  /** The post author deletes any comment on their own post (AC-008.7). */
  async deleteComment(memberId: string, commentId: string): Promise<{ status: 'ok' } | Denied> {
    const comment = await this.#feed.comment(commentId);
    if (!comment) {
      return denied;
    }
    const post = await this.#feed.post(comment.postId);
    if (!post || post.authorId !== memberId) {
      return denied;
    }
    await this.#feed.deleteComment(commentId);
    return { status: 'ok' };
  }

  /** One reaction per follower on a post; reacting again replaces it (AC-008.4). */
  async react(memberId: string, postId: string, kind: string): Promise<{ status: 'ok' } | Denied> {
    const post = await this.#feed.post(postId);
    if (!post || post.withdrawnAt !== null) {
      return denied;
    }
    if (post.authorId !== memberId && !await this.#accepted(post.authorId, memberId)) {
      return denied;
    }
    const existing = await this.#feed.reaction(postId, memberId);
    await this.#feed.saveReaction({
      id: existing?.id ?? this.#ids.next(),
      postId,
      memberId,
      kind: kind.trim().slice(0, 40) || 'clap',
      createdAt: existing?.createdAt ?? this.#clock.now(),
    });
    return { status: 'ok' };
  }

  /** There is no leaderboard and no ranking count (AC-008.5). */
  static async leaderboard(): Promise<{ status: 'not_found' }> {
    return { status: 'not_found' };
  }

  /** There is no member search; a code the author shares is the only way in (AC-008.11). */
  static async searchMembers(): Promise<{ status: 'not_found' }> {
    return { status: 'not_found' };
  }

  async #accepted(authorId: string, followerId: string): Promise<boolean> {
    const follow = await this.#feed.follow(authorId, followerId);
    return follow?.status === 'accepted' && follow.blockedAt === null;
  }
}
