import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  api, bearer, completeSession, db, logSet, memberToken, newEmail, openDraft, resetAttempts,
  signInMemberUi, signUpMember,
} from './training-support';

// 007/T-114: follows, posts, comments, reactions, blocks, and rate limits, with two members.
// Real screens, real API, real Postgres.

type Member = { email: string; token: string };

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function member(request: APIRequestContext, tag: string): Promise<Member> {
  const email = newEmail(tag);
  await signUpMember(request, email);
  return { email, token: await memberToken(request, email) };
}

/** A completed session with one exercise; answers the session id. */
async function completedSession(request: APIRequestContext, author: Member): Promise<string> {
  const sessionId = await openDraft(request, author.token);
  await logSet(request, author.token, sessionId, {
    exerciseName: 'Supino reto', loadKg: 100, reps: 8, kind: 'work',
  });
  await logSet(request, author.token, sessionId, {
    exerciseName: 'Supino reto', loadKg: 100, reps: 8, kind: 'work',
  });
  await completeSession(request, author.token, sessionId);
  return sessionId;
}

async function issueCode(request: APIRequestContext, author: Member): Promise<string> {
  const res = await request.post(`${api}/v1/app/training/follows/code`, { headers: bearer(author.token) });
  expect(res.status()).toBe(201);
  return (await res.json() as { code: string }).code;
}

async function requestFollow(request: APIRequestContext, follower: Member, code: string) {
  return request.post(`${api}/v1/app/training/follows/requests`, {
    headers: bearer(follower.token),
    data: { code },
  });
}

async function followBetween(
  request: APIRequestContext,
  author: Member,
  follower: Member,
  verdict: 'accepted' | 'rejected' = 'accepted',
) {
  const code = await issueCode(request, author);
  const asked = await requestFollow(request, follower, code);
  expect(asked.status()).toBe(201);
  const follow = await asked.json() as { id: string; status: string };
  const answered = await request.post(`${api}/v1/app/training/follows/${follow.id}/answer`, {
    headers: bearer(author.token),
    data: { verdict },
  });
  expect(answered.status()).toBe(200);
  return (await answered.json() as { id: string; followerId: string; status: string });
}

async function publish(
  request: APIRequestContext,
  author: Member,
  sessionId: string,
): Promise<string> {
  const res = await request.post(`${api}/v1/app/training/posts`, {
    headers: bearer(author.token),
    data: { sessionId },
  });
  expect(res.status()).toBe(201);
  return (await res.json() as { id: string }).id;
}

async function getPost(request: APIRequestContext, reader: Member, postId: string) {
  return request.get(`${api}/v1/app/training/posts/${postId}`, { headers: bearer(reader.token) });
}

async function comment(request: APIRequestContext, reader: Member, postId: string, body: string) {
  return request.post(`${api}/v1/app/training/posts/${postId}/comments`, {
    headers: bearer(reader.token),
    data: { body },
  });
}

async function authorId(request: APIRequestContext, author: Member): Promise<string> {
  const res = await request.get(`${api}/v1/app/training/preferences`, {
    headers: bearer(author.token),
  });
  return (await res.json() as { memberId: string }).memberId;
}

test('AC-008.1 followers see nothing before publishing; the published post has names, counts, and reps — no loads', async ({ browser, page, request }) => {
  test.setTimeout(180_000);
  const author = await member(request, 'author1');
  const follower = await member(request, 'follower1');
  const authorAccount = await authorId(request, author);
  await followBetween(request, author, follower);
  const sessionId = await completedSession(request, author);

  const before = await request.get(`${api}/v1/app/training/feed/${authorAccount}`, { headers: bearer(follower.token) });
  expect((await before.json() as { posts: unknown[] }).posts).toHaveLength(0);

  await signInMemberUi(page, author.email);
  await page.goto(`/treinos/sessao/${sessionId}`);
  await page.getByTestId('publish-session').click();
  await expect(page.getByTestId('publish-session')).toContainText('Publicado');

  const after = await request.get(`${api}/v1/app/training/feed/${authorAccount}`, { headers: bearer(follower.token) });
  type PostLine = { exerciseName: string; setCount: number; reps: number[] };
  type PostRow = { id: string; lines: PostLine[] };
  const { posts } = await after.json() as { posts: PostRow[] };
  expect(posts).toHaveLength(1);
  expect(posts[0]!.lines[0]).toMatchObject({ exerciseName: 'Supino reto', setCount: 2, reps: [8, 8] });
  const raw = JSON.stringify(posts[0]);
  ['loadKg', 'rpe', 'plates', 'restSeconds', 'meal', 'measurement'].forEach((field) => {
    expect(raw).not.toContain(field);
  });

  const followerPage = await browser.newPage();
  await signInMemberUi(followerPage, follower.email);
  await followerPage.goto('/treinos/social');
  await followerPage.getByTestId(`feed-${authorAccount}`).click();
  await expect(followerPage.getByTestId(`post-${posts[0]!.id}`)).toContainText('Supino reto 2×');
  await followerPage.close();
});

test('AC-008.2 a pending follower is denied; after acceptance the post opens', async ({ request }) => {
  test.setTimeout(120_000);
  const author = await member(request, 'author2');
  const follower = await member(request, 'follower2');
  const code = await issueCode(request, author);
  const asked = await requestFollow(request, follower, code);
  const follow = await asked.json() as { id: string };
  const authorAccount = await authorId(request, author);

  const pending = await request.get(`${api}/v1/app/training/feed/${authorAccount}`, { headers: bearer(follower.token) });
  expect(pending.status()).toBe(403);

  await request.post(`${api}/v1/app/training/follows/${follow.id}/answer`, {
    headers: bearer(author.token),
    data: { verdict: 'accepted' },
  });
  const accepted = await request.get(`${api}/v1/app/training/feed/${authorAccount}`, { headers: bearer(follower.token) });
  expect(accepted.status()).toBe(200);
});

test('AC-008.3 a 281-character comment is refused, a 20-character one shows for followers only', async ({ request }) => {
  test.setTimeout(120_000);
  const author = await member(request, 'author3');
  const follower = await member(request, 'follower3');
  const outsider = await member(request, 'outsider3');
  await followBetween(request, author, follower);
  const postId = await publish(request, author, await completedSession(request, author));

  const long = await comment(request, follower, postId, 'x'.repeat(281));
  expect(long.status()).toBe(400);

  const sent = await comment(request, follower, postId, 'Boa sessão de hoje!!');
  expect(sent.status()).toBe(201);
  const view = await getPost(request, author, postId);
  const { comments } = await view.json() as { comments: { body: string }[] };
  expect(comments.map((item) => item.body)).toContain('Boa sessão de hoje!!');

  const denied = await getPost(request, outsider, postId);
  expect(denied.status()).toBe(403);
});

test('AC-008.4 three reactions answer only whether the caller reacted, with no count', async ({ request }) => {
  test.setTimeout(120_000);
  const author = await member(request, 'author4');
  const one = await member(request, 'one4');
  const two = await member(request, 'two4');
  await followBetween(request, author, one);
  await followBetween(request, author, two);
  const postId = await publish(request, author, await completedSession(request, author));

  await [author, one, two].reduce<Promise<void>>(async (chain, reader) => {
    await chain;
    const reacted = await request.put(`${api}/v1/app/training/posts/${postId}/reaction`, {
      headers: bearer(reader.token),
      data: { kind: 'like' },
    });
    expect(reacted.status()).toBe(200);
  }, Promise.resolve());

  await [author, one, two].reduce<Promise<void>>(async (chain, reader) => {
    await chain;
    const view = await getPost(request, reader, postId);
    const body = await view.text();
    expect(JSON.parse(body) as { reacted: boolean }).toMatchObject({ reacted: true });
    expect(body).not.toContain('"count"');
  }, Promise.resolve());
});

test('AC-008.5 there is no leaderboard or ranking', async ({ request }) => {
  test.setTimeout(120_000);
  const someone = await member(request, 'boards');
  const author = await member(request, 'boards-author');
  const authorAccount = await authorId(request, author);
  const paths = [
    '/v1/app/training/leaderboard',
    '/v1/app/training/ranking',
    `/v1/app/training/feed/${authorAccount}/leaderboard`,
  ];
  await paths.reduce<Promise<void>>(async (chain, path) => {
    await chain;
    const res = await request.get(`${api}${path}`, { headers: bearer(someone.token) });
    expect(res.status()).toBe(404);
  }, Promise.resolve());
});

test('AC-008.6 a revoked follower is denied on the next read', async ({ request }) => {
  test.setTimeout(120_000);
  const author = await member(request, 'author6');
  const follower = await member(request, 'follower6');
  const follow = await followBetween(request, author, follower);
  const postId = await publish(request, author, await completedSession(request, author));
  expect((await getPost(request, follower, postId)).status()).toBe(200);

  const revoked = await request.post(`${api}/v1/app/training/follows/${follow.followerId}/revoke`, {
    headers: bearer(author.token),
  });
  expect(revoked.status()).toBe(200);
  expect((await getPost(request, follower, postId)).status()).toBe(403);
});

test('AC-008.7 a comment deleted by the author is gone for every reader', async ({ request }) => {
  test.setTimeout(120_000);
  const author = await member(request, 'author7');
  const follower = await member(request, 'follower7');
  await followBetween(request, author, follower);
  const postId = await publish(request, author, await completedSession(request, author));
  const sent = await comment(request, follower, postId, 'Comentário para apagar');
  const { id: commentId } = await sent.json() as { id: string };

  const removed = await request.delete(`${api}/v1/app/training/comments/${commentId}`, {
    headers: bearer(author.token),
  });
  expect(removed.status()).toBe(200);

  await [author, follower].reduce<Promise<void>>(async (chain, reader) => {
    await chain;
    const view = await getPost(request, reader, postId);
    const { comments } = await view.json() as { comments: unknown[] };
    expect(comments).toHaveLength(0);
  }, Promise.resolve());
});

test('AC-008.8 a rejected person is refused even with a new code until the block is lifted', async ({ request }) => {
  test.setTimeout(120_000);
  const author = await member(request, 'author8');
  const follower = await member(request, 'follower8');
  const follow = await followBetween(request, author, follower, 'rejected');

  const oldCode = await issueCode(request, author);
  const newCode = await issueCode(request, author);
  expect((await requestFollow(request, follower, newCode)).ok()).toBe(false);

  const lifted = await request.post(`${api}/v1/app/training/follows/${follow.followerId}/lift-block`, {
    headers: bearer(author.token),
  });
  expect(lifted.status()).toBe(200);
  const again = await requestFollow(request, follower, newCode);
  expect(again.status()).toBe(201);
  expect((await again.json() as { status: string }).status).toBe('pending');

  // The new code invalidated the earlier one (AC-008.8, AC-008.13).
  expect((await requestFollow(request, follower, oldCode)).ok()).toBe(false);
});

test('AC-008.9 comments past the rate limit are refused and nothing is saved', async ({ request }) => {
  test.setTimeout(300_000);
  const author = await member(request, 'author9');
  const follower = await member(request, 'follower9');
  await followBetween(request, author, follower);
  const postId = await publish(request, author, await completedSession(request, author));

  // Parallel suites reset auth_attempts in their own beforeEach, which can reopen the
  // budget mid-run: comment until the limiter refuses instead of assuming a fresh counter.
  // The exact 100-comment budget is proven by the unit suite (training-feed.test.ts).
  let accepted = 0;
  let refused = false;
  const batches = Array.from({ length: 16 }, (_, batch) => batch);
  await batches.reduce<Promise<void>>(async (chain, batch) => {
    await chain;
    if (refused) return;
    const results = await Promise.all(Array.from(
      { length: 25 },
      (_, at) => comment(request, follower, postId, `Comentário ${batch * 25 + at}`),
    ));
    results.forEach((res) => {
      if (res.status() === 201) accepted += 1;
      else if (res.status() === 429) refused = true;
      else expect(res.status()).toBe(201);
    });
  }, Promise.resolve());
  expect(refused).toBe(true);

  const view = await getPost(request, author, postId);
  expect((await view.json() as { comments: unknown[] }).comments).toHaveLength(accepted);
});

test('AC-008.10 a comment with a script tag is shown as text and does not run', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const author = await member(request, 'author10');
  const follower = await member(request, 'follower10');
  await followBetween(request, author, follower);
  const postId = await publish(request, author, await completedSession(request, author));
  const payload = '<script>window.pwned=1</script>marcador';
  expect((await comment(request, follower, postId, payload)).status()).toBe(201);

  const reader = await browser.newPage();
  await signInMemberUi(reader, follower.email);
  await reader.goto('/treinos/social');
  await reader.getByTestId(`feed-${await authorId(request, author)}`).click();
  await reader.getByTestId(`post-${postId}`).click();
  const rendered = reader.locator('li', { hasText: 'marcador' }).last();
  await expect(rendered).toBeVisible();
  expect(await rendered.textContent()).toContain(payload);
  expect(await reader.evaluate(() => (window as { pwned?: number }).pwned)).toBeUndefined();
  await reader.close();
});

test('AC-008.11 an unknown code is denied exactly like an invisible account, with no account list', async ({ request }) => {
  test.setTimeout(120_000);
  const follower = await member(request, 'unknown11');
  const first = await requestFollow(request, follower, 'codigo-que-nao-existe-1');
  const second = await requestFollow(request, follower, 'codigo-que-nao-existe-2');
  expect(first.status()).toBe(second.status());
  expect(first.ok()).toBe(false);
  expect(await first.text()).toBe(await second.text());
  const body = await first.text();
  expect(body).not.toContain('accounts');
  expect(body).not.toContain('members');
});

test('AC-008.12 follow requests past the rate limit are refused and nothing is saved', async ({ request }) => {
  test.setTimeout(300_000);
  const author = await member(request, 'author12');
  const follower = await member(request, 'follower12');
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, at) => requestFollow(request, follower, `codigo-invalido-${at}`)),
  );
  results.forEach((res) => expect(res.ok()).toBe(false));
  results.forEach((res) => expect(res.status()).not.toBe(429));

  const code = await issueCode(request, author);
  const over = await requestFollow(request, follower, code);
  expect(over.status()).toBe(429);

  const follows = await request.get(`${api}/v1/app/training/follows`, { headers: bearer(follower.token) });
  expect((await follows.json() as { follows: unknown[] }).follows).toHaveLength(0);
});

test('AC-008.13 after the block is lifted the current code works and an earlier code is refused', async ({ request }) => {
  test.setTimeout(120_000);
  const author = await member(request, 'author13');
  const follower = await member(request, 'follower13');
  const follow = await followBetween(request, author, follower, 'rejected');
  const earlierCode = await issueCode(request, author);
  const currentCode = await issueCode(request, author);
  expect((await requestFollow(request, follower, earlierCode)).ok()).toBe(false);

  await request.post(`${api}/v1/app/training/follows/${follow.followerId}/lift-block`, {
    headers: bearer(author.token),
  });
  const pending = await requestFollow(request, follower, currentCode);
  expect(pending.status()).toBe(201);
  expect((await pending.json() as { status: string }).status).toBe('pending');

  const stale = await requestFollow(request, follower, earlierCode);
  expect(stale.ok()).toBe(false);
});
