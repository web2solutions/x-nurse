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
  find(id: string): Promise<MemberPost | null>;
  replace(post: MemberPost): Promise<void>;
  remove(accountId: string, id: string): Promise<void>;
}

type RevisedPost =
  | { status: 'ok'; post: MemberPost }
  | { status: 'refused'; reason: 'empty' }
  | { status: 'not_found' };

function cleaned(
  title: string,
  body: string,
): { status: 'ok'; title: string; body: string } | { status: 'refused'; reason: 'empty' } {
  const cleanTitle = title.trim();
  const cleanBody = body.trim();
  const tooLong = cleanTitle.length > 160 || cleanBody.length > 8000;
  if (cleanTitle.length === 0 || cleanBody.length === 0 || tooLong) {
    return { status: 'refused', reason: 'empty' };
  }
  return { status: 'ok', title: cleanTitle, body: cleanBody };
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
    const text = cleaned(title, body);
    if (text.status === 'refused') {
      return text;
    }
    const post: MemberPost = {
      id: this.#store.nextId(),
      accountId,
      area,
      title: text.title,
      body: text.body,
      createdAt: this.#clock(),
    };
    await this.#store.save(post);
    return { status: 'ok', post };
  }

  /** Replaces the title and body. The area and the original time stay. */
  async revise(
    accountId: string,
    id: string,
    title: string,
    body: string,
  ): Promise<RevisedPost> {
    const current = await this.#own(accountId, id);
    if (!current) {
      return { status: 'not_found' };
    }
    const text = cleaned(title, body);
    if (text.status === 'refused') {
      return text;
    }
    const post: MemberPost = { ...current, title: text.title, body: text.body };
    await this.#store.replace(post);
    return { status: 'ok', post };
  }

  async remove(
    accountId: string,
    id: string,
  ): Promise<{ status: 'ok' } | { status: 'not_found' }> {
    const current = await this.#own(accountId, id);
    if (!current) {
      return { status: 'not_found' };
    }
    await this.#store.remove(accountId, id);
    return { status: 'ok' };
  }

  list(area: MemberPost['area']): Promise<MemberPost[]> {
    return this.#store.list(area);
  }

  async #own(accountId: string, id: string): Promise<MemberPost | null> {
    const current = await this.#store.find(id);
    return current?.accountId === accountId ? current : null;
  }
}
