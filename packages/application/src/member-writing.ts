export type MemberPost = {
  id: string;
  accountId: string;
  area: 'looksmaxxing' | 'blog';
  title: string;
  body: string;
  createdAt: Date;
};

export interface PostStore {
  nextId(): string;
  save(post: MemberPost): Promise<void>;
  list(area: MemberPost['area']): Promise<MemberPost[]>;
}

/** Member writing for looksmaxxing and blogs (XNU-132). No affiliate, offer, or vendor rank. */
export default class MemberWriting {
  readonly #store: PostStore;

  readonly #clock: () => Date;

  constructor(store: PostStore, clock: () => Date = () => new Date()) {
    this.#store = store;
    this.#clock = clock;
  }

  async write(
    accountId: string,
    area: MemberPost['area'],
    title: string,
    body: string,
  ): Promise<{ status: 'ok'; post: MemberPost } | { status: 'refused'; reason: 'empty' }> {
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    const tooLong = cleanTitle.length > 160 || cleanBody.length > 8000;
    if (cleanTitle.length === 0 || cleanBody.length === 0 || tooLong) {
      return { status: 'refused', reason: 'empty' };
    }
    const post: MemberPost = {
      id: this.#store.nextId(),
      accountId,
      area,
      title: cleanTitle,
      body: cleanBody,
      createdAt: this.#clock(),
    };
    await this.#store.save(post);
    return { status: 'ok', post };
  }

  list(area: MemberPost['area']): Promise<MemberPost[]> {
    return this.#store.list(area);
  }
}
