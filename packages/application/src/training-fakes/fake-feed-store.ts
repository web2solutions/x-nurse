import type {
  CommentRecord,
  FeedStore,
  FollowRecord,
  PostRecord,
  ReactionRecord,
} from '../training-ports';

import { copy } from './helpers';

export default class FakeFeedStore implements FeedStore {
  readonly #follows = new Map<string, FollowRecord>();

  readonly #posts = new Map<string, PostRecord>();

  readonly #comments = new Map<string, CommentRecord>();

  readonly #reactions = new Map<string, ReactionRecord>();

  async follow(authorId: string, followerId: string): Promise<FollowRecord | null> {
    const found = [...this.#follows.values()].find(
      (follow) => follow.authorId === authorId && follow.followerId === followerId,
    );
    return found ? copy(found) : null;
  }

  async saveFollow(follow: FollowRecord): Promise<void> {
    this.#follows.set(follow.id, copy(follow));
  }

  async followsOf(authorId: string): Promise<FollowRecord[]> {
    return [...this.#follows.values()]
      .filter((follow) => follow.authorId === authorId)
      .map(copy);
  }

  async followsOfMember(memberId: string): Promise<FollowRecord[]> {
    return [...this.#follows.values()]
      .filter((follow) => follow.authorId === memberId || follow.followerId === memberId)
      .map(copy);
  }

  async post(id: string): Promise<PostRecord | null> {
    const found = this.#posts.get(id);
    return found ? copy(found) : null;
  }

  async postBySession(sessionId: string): Promise<PostRecord | null> {
    const found = [...this.#posts.values()].find((post) => post.sessionId === sessionId);
    return found ? copy(found) : null;
  }

  async postsOf(authorId: string): Promise<PostRecord[]> {
    return [...this.#posts.values()]
      .filter((post) => post.authorId === authorId && post.withdrawnAt === null)
      .map(copy);
  }

  async savePost(post: PostRecord): Promise<void> {
    this.#posts.set(post.id, copy(post));
  }

  async comments(postId: string): Promise<CommentRecord[]> {
    return [...this.#comments.values()]
      .filter((comment) => comment.postId === postId)
      .map(copy);
  }

  async comment(id: string): Promise<CommentRecord | null> {
    const found = this.#comments.get(id);
    return found ? copy(found) : null;
  }

  async saveComment(comment: CommentRecord): Promise<void> {
    this.#comments.set(comment.id, copy(comment));
  }

  async deleteComment(id: string): Promise<void> {
    this.#comments.delete(id);
  }

  async reactionCount(postId: string): Promise<number> {
    return [...this.#reactions.values()].filter((reaction) => reaction.postId === postId).length;
  }

  async reaction(postId: string, memberId: string): Promise<ReactionRecord | null> {
    const found = [...this.#reactions.values()].find(
      (reaction) => reaction.postId === postId && reaction.memberId === memberId,
    );
    return found ? copy(found) : null;
  }

  async saveReaction(reaction: ReactionRecord): Promise<void> {
    this.#reactions.set(reaction.id, copy(reaction));
  }

  async deleteReaction(postId: string, memberId: string): Promise<void> {
    const found = [...this.#reactions.values()].find(
      (reaction) => reaction.postId === postId && reaction.memberId === memberId,
    );
    if (found) {
      this.#reactions.delete(found.id);
    }
  }

  async deleteReactionsOf(postId: string): Promise<void> {
    [...this.#reactions.values()]
      .filter((reaction) => reaction.postId === postId)
      .forEach((reaction) => this.#reactions.delete(reaction.id));
  }

  async deleteMember(memberId: string): Promise<void> {
    const ownPosts = [...this.#posts.values()]
      .filter((post) => post.authorId === memberId)
      .map((post) => post.id);
    [...this.#comments.values()].forEach((comment) => {
      if (comment.authorId === memberId || ownPosts.includes(comment.postId)) {
        this.#comments.delete(comment.id);
      }
    });
    [...this.#reactions.values()].forEach((reaction) => {
      if (reaction.memberId === memberId || ownPosts.includes(reaction.postId)) {
        this.#reactions.delete(reaction.id);
      }
    });
    ownPosts.forEach((id) => this.#posts.delete(id));
    [...this.#follows.values()].forEach((follow) => {
      if (follow.authorId === memberId || follow.followerId === memberId) {
        this.#follows.delete(follow.id);
      }
    });
  }
}
