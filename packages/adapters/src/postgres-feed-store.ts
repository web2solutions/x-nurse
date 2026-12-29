import type {
  CommentRecord,
  FeedStore,
  FollowRecord,
  PostRecord,
  ReactionRecord,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { BackendError } from '@x-nurse/domain';
import { withAccount } from './group-access';

type FollowRow = {
  id: string;
  author_id: string;
  follower_id: string;
  status: FollowRecord['status'];
  blocked_at: Date | null;
  created_at: Date;
};

type PostRow = {
  id: string;
  author_id: string;
  session_id: string;
  local_day: string | Date;
  routine_title: string | null;
  lines: PostRecord['lines'] | string;
  published_at: Date;
  withdrawn_at: Date | null;
};

type CommentRow = {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  created_at: Date;
};

type ReactionRow = {
  id: string;
  post_id: string;
  member_id: string;
  kind: string;
  created_at: Date;
};

const followColumns = 'id, author_id, follower_id, status, blocked_at, created_at';
// lines as text: the PGlite harness mangles json arrays on the way out, so both drivers hand
// over the JSON string and #post parses it.
const postColumns = `id, author_id, session_id, local_day, routine_title, lines::text AS lines,
  published_at, withdrawn_at`;

/**
 * The follow-only feed. Every call runs in the account scope of the acting member; the
 * row-level security of 007/T-101 decides what the pair, the post, the comments, and the
 * reactions show to that account.
 */
export default class PostgresFeedStore implements FeedStore {
  readonly #sequelize: Sequelize;

  readonly #accountId: string | null;

  constructor(sequelize: Sequelize, accountId: string | null = null) {
    this.#sequelize = sequelize;
    this.#accountId = accountId;
  }

  async follow(authorId: string, followerId: string): Promise<FollowRecord | null> {
    const rows = await this.#scoped(followerId, (transaction) => this.#query(
      transaction,
      `SELECT ${followColumns} FROM follows WHERE author_id = :authorId AND follower_id = :followerId`,
      { authorId, followerId },
    )) as unknown as FollowRow[];
    const row = rows[0];
    return row ? PostgresFeedStore.#follow(row) : null;
  }

  async saveFollow(follow: FollowRecord): Promise<void> {
    await this.#scoped(follow.followerId, (transaction) => this.#query(
      transaction,
      `INSERT INTO follows (id, author_id, follower_id, status, blocked_at, created_at)
       VALUES (:id, :authorId, :followerId, :status, :blockedAt, :createdAt)
       ON CONFLICT (author_id, follower_id) DO UPDATE SET status = EXCLUDED.status,
         blocked_at = EXCLUDED.blocked_at`,
      {
        id: follow.id,
        authorId: follow.authorId,
        followerId: follow.followerId,
        status: follow.status,
        blockedAt: follow.blockedAt,
        createdAt: follow.createdAt,
      },
    ));
  }

  async followsOf(authorId: string): Promise<FollowRecord[]> {
    const rows = await this.#scoped(authorId, (transaction) => this.#query(
      transaction,
      `SELECT ${followColumns} FROM follows WHERE author_id = :authorId ORDER BY created_at`,
      { authorId },
    )) as unknown as FollowRow[];
    return rows.map(PostgresFeedStore.#follow);
  }

  async followsOfMember(memberId: string): Promise<FollowRecord[]> {
    const rows = await this.#scoped(memberId, (transaction) => this.#query(
      transaction,
      `SELECT ${followColumns} FROM follows
       WHERE author_id = :memberId OR follower_id = :memberId ORDER BY created_at`,
      { memberId },
    )) as unknown as FollowRow[];
    return rows.map(PostgresFeedStore.#follow);
  }

  async post(id: string): Promise<PostRecord | null> {
    const rows = await this.#scoped(null, (transaction) => this.#query(
      transaction,
      `SELECT ${postColumns} FROM session_posts WHERE id = :id`,
      { id },
    )) as unknown as PostRow[];
    const row = rows[0];
    return row ? PostgresFeedStore.#post(row) : null;
  }

  async postBySession(sessionId: string): Promise<PostRecord | null> {
    const rows = await this.#scoped(null, (transaction) => this.#query(
      transaction,
      `SELECT ${postColumns} FROM session_posts WHERE session_id = :sessionId`,
      { sessionId },
    )) as unknown as PostRow[];
    const row = rows[0];
    return row ? PostgresFeedStore.#post(row) : null;
  }

  async postsOf(authorId: string): Promise<PostRecord[]> {
    const rows = await this.#scoped(authorId, (transaction) => this.#query(
      transaction,
      `SELECT ${postColumns} FROM session_posts
       WHERE author_id = :authorId AND withdrawn_at IS NULL
       ORDER BY published_at DESC`,
      { authorId },
    )) as unknown as PostRow[];
    return rows.map(PostgresFeedStore.#post);
  }

  async savePost(post: PostRecord): Promise<void> {
    await this.#scoped(post.authorId, (transaction) => this.#query(
      transaction,
      `INSERT INTO session_posts (id, author_id, session_id, local_day, routine_title, lines,
         published_at, withdrawn_at)
       VALUES (:id, :authorId, :sessionId, :localDay, :routineTitle, :lines, :publishedAt,
         :withdrawnAt)
       ON CONFLICT (id) DO UPDATE SET withdrawn_at = EXCLUDED.withdrawn_at`,
      {
        id: post.id,
        authorId: post.authorId,
        sessionId: post.sessionId,
        localDay: post.localDay,
        routineTitle: post.routineTitle,
        lines: JSON.stringify(post.lines),
        publishedAt: post.publishedAt,
        withdrawnAt: post.withdrawnAt,
      },
    ));
  }

  async comments(postId: string): Promise<CommentRecord[]> {
    const rows = await this.#scoped(null, (transaction) => this.#query(
      transaction,
      'SELECT id, post_id, author_id, body, created_at FROM session_comments WHERE post_id = :postId ORDER BY created_at',
      { postId },
    )) as unknown as CommentRow[];
    return rows.map(PostgresFeedStore.#comment);
  }

  async comment(id: string): Promise<CommentRecord | null> {
    const rows = await this.#scoped(null, (transaction) => this.#query(
      transaction,
      'SELECT id, post_id, author_id, body, created_at FROM session_comments WHERE id = :id',
      { id },
    )) as unknown as CommentRow[];
    const row = rows[0];
    return row ? PostgresFeedStore.#comment(row) : null;
  }

  async saveComment(comment: CommentRecord): Promise<void> {
    await this.#scoped(comment.authorId, (transaction) => this.#query(
      transaction,
      `INSERT INTO session_comments (id, post_id, author_id, body, created_at)
       VALUES (:id, :postId, :authorId, :body, :createdAt)`,
      {
        id: comment.id,
        postId: comment.postId,
        authorId: comment.authorId,
        body: comment.body,
        createdAt: comment.createdAt,
      },
    ));
  }

  async deleteComment(id: string): Promise<void> {
    await this.#scoped(null, (transaction) => this.#query(
      transaction,
      'DELETE FROM session_comments WHERE id = :id',
      { id },
    ));
  }

  async reactionCount(postId: string): Promise<number> {
    const rows = await this.#scoped(null, (transaction) => this.#query(
      transaction,
      'SELECT count(*)::int AS total FROM session_reactions WHERE post_id = :postId',
      { postId },
    )) as unknown as { total: number }[];
    return rows[0]?.total ?? 0;
  }

  async reaction(postId: string, memberId: string): Promise<ReactionRecord | null> {
    const rows = await this.#scoped(memberId, (transaction) => this.#query(
      transaction,
      'SELECT id, post_id, member_id, kind, created_at FROM session_reactions WHERE post_id = :postId AND member_id = :memberId',
      { postId, memberId },
    )) as unknown as ReactionRow[];
    const row = rows[0];
    return row ? PostgresFeedStore.#reaction(row) : null;
  }

  async saveReaction(reaction: ReactionRecord): Promise<void> {
    await this.#scoped(reaction.memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO session_reactions (id, post_id, member_id, kind, created_at)
       VALUES (:id, :postId, :memberId, :kind, :createdAt)
       ON CONFLICT (post_id, member_id) DO UPDATE SET kind = EXCLUDED.kind`,
      {
        id: reaction.id,
        postId: reaction.postId,
        memberId: reaction.memberId,
        kind: reaction.kind,
        createdAt: reaction.createdAt,
      },
    ));
  }

  async deleteReaction(postId: string, memberId: string): Promise<void> {
    await this.#scoped(memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM session_reactions WHERE post_id = :postId AND member_id = :memberId',
      { postId, memberId },
    ));
  }

  async deleteReactionsOf(postId: string): Promise<void> {
    await this.#scoped(null, (transaction) => this.#query(
      transaction,
      'DELETE FROM session_reactions WHERE post_id = :postId',
      { postId },
    ));
  }

  async deleteMember(memberId: string): Promise<void> {
    await this.#scoped(memberId, async (transaction) => {
      await this.#query(
        transaction,
        `DELETE FROM session_comments
         WHERE author_id = :memberId
            OR post_id IN (SELECT id FROM session_posts WHERE author_id = :memberId)`,
        { memberId },
      );
      await this.#query(
        transaction,
        `DELETE FROM session_reactions
         WHERE member_id = :memberId
            OR post_id IN (SELECT id FROM session_posts WHERE author_id = :memberId)`,
        { memberId },
      );
      await this.#query(
        transaction,
        'DELETE FROM session_posts WHERE author_id = :memberId',
        { memberId },
      );
      await this.#query(
        transaction,
        'DELETE FROM follows WHERE author_id = :memberId OR follower_id = :memberId',
        { memberId },
      );
    });
  }

  #scoped<T>(
    fallback: string | null,
    work: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    const accountId = this.#accountId ?? fallback;
    if (accountId === null) {
      throw new BackendError('internal', 'feed.no_scope', 'feed store without an account scope');
    }
    return withAccount(this.#sequelize, accountId, work);
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #follow(row: FollowRow): FollowRecord {
    return {
      id: row.id,
      authorId: row.author_id,
      followerId: row.follower_id,
      status: row.status,
      blockedAt: row.blocked_at ? new Date(row.blocked_at) : null,
      createdAt: new Date(row.created_at),
    };
  }

  static #post(row: PostRow): PostRecord {
    const lines = typeof row.lines === 'string'
      ? JSON.parse(row.lines) as PostRecord['lines']
      : row.lines;
    return {
      id: row.id,
      authorId: row.author_id,
      sessionId: row.session_id,
      localDay: typeof row.local_day === 'string'
        ? row.local_day.slice(0, 10)
        : row.local_day.toISOString().slice(0, 10),
      routineTitle: row.routine_title,
      lines,
      publishedAt: new Date(row.published_at),
      withdrawnAt: row.withdrawn_at ? new Date(row.withdrawn_at) : null,
    };
  }

  static #comment(row: CommentRow): CommentRecord {
    return {
      id: row.id,
      postId: row.post_id,
      authorId: row.author_id,
      body: row.body,
      createdAt: new Date(row.created_at),
    };
  }

  static #reaction(row: ReactionRow): ReactionRecord {
    return {
      id: row.id,
      postId: row.post_id,
      memberId: row.member_id,
      kind: row.kind,
      createdAt: new Date(row.created_at),
    };
  }
}
