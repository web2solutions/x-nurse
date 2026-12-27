import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  DietCatalogImport, hashPassword, migrateUp, migrationsDirectory, nodeHmacSha1,
  PostgresDietStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import {
  ApiClient, type ApiFailure, type RecipeReviewDetailView, type RecipeReviewStateName,
} from '@x-nurse/contracts';
import { TotpVerifier } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import Application from './application';
import listenForTest from './listen-for-test';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};
const password = 'operator long password';
const occasions = ['breakfast', 'meal', 'snack', 'dessert', 'pre-training', 'post-training'];
const idOf = (digit: number) => `${String(digit).repeat(8)}-1111-4111-8111-111111111111`;

/** Each digit is another proportion, so no dish repeats another one. */
const dish = (digit: number, change: object = {}) => ({
  id: idOf(digit),
  slug: `prato-${digit}`,
  name: `Prato ${digit}`,
  occasion: 'meal',
  yieldPortions: 1,
  diets: ['vegana'],
  items: [{ namePt: 'Tofu', grams: 300 }, { namePt: 'Brócolis', grams: digit * 40 }],
  steps: [{ text: 'Grelhe o tofu.', minutes: 8 }, { text: 'Junte o brócolis.', minutes: null }],
  reviewedBy: 'Maria Souza',
  reviewedOn: '2026-12-24',
  review: 'bulk',
  ...change,
});

describe('the recipe review routes (037)', () => {
  let database: Sequelize;
  let application: Application;
  let client: ApiClient;
  let base: string;
  let dir: string;
  let editor: string;
  let finance: string;
  let support: string;

  const read = (digit: number) => client.adminRecipe(editor, idOf(digit));

  const failure = (work: Promise<unknown>): Promise<Partial<ApiFailure>> => work.then(
    () => ({ code: 'none' }),
    ({ status, code, fields }: ApiFailure) => ({ status, code, fields }),
  );

  const states = (counts: { state: RecipeReviewStateName; count: number }[]) => (
    Object.fromEntries(counts.filter(({ count }) => count > 0)
      .map(({ state, count }) => [state, count]))
  );

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'recipe-routes-'));
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const hash = await hashPassword(password);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
         ('00000000-0000-4000-8000-000000000371', 'editor@example.com', :hash, ARRAY['catalog editor']),
         ('00000000-0000-4000-8000-000000000372', 'finance@example.com', :hash, ARRAY['affiliate finance']),
         ('00000000-0000-4000-8000-000000000373', 'agent@example.com', :hash, ARRAY['support'])`,
      { replacements: { hash } },
    );
    await database.query(
      `INSERT INTO foods (id, name_pt, category) VALUES
         ('22222222-2222-4222-8222-222222222222', 'Tofu', 'Outros'),
         ('33333333-3333-4333-8333-333333333333', 'Brócolis', 'Vegetais')`,
    );
    await database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       SELECT f.id, n.nutrient, n.value, n.value FROM foods f
       CROSS JOIN (VALUES ('calories', 100), ('carbohydrate', 2), ('sodium', 10))
         AS n (nutrient, value)`,
    );
    const free = {
      excludes: { categories: [], foods: [], except: [] }, maxCarbohydrate: null, maxSodium: null,
    };
    const write = (name: string, value: unknown): string => {
      const file = path.join(dir, name);
      writeFileSync(file, JSON.stringify(value));
      return file;
    };
    await new DietCatalogImport(database).apply({
      diets: write('diets.json', [{
        slug: 'vegana', name: 'Vegana', summary: 'Resumo.', body: 'Texto.', sort: 1, limits: free,
      }]),
      recipes: write('recipes.json', {
        format: 2,
        recipes: [
          ...occasions.map((occasion, index) => dish(index + 1, { occasion })),
          dish(7, { notes: ['O preparo não diz que o tofu é cru.'] }),
          // Below the minimum energy of a meal, so a rule keeps it out.
          dish(8, {
            items: [{ namePt: 'Tofu', grams: 40 }, { namePt: 'Brócolis', grams: 20 }],
          }),
        ],
      }),
      menus: write('menus.json', occasions.map((occasion, index) => ({
        diet: 'vegana', dayKind: 'rest', occasion, recipeSlug: `prato-${index + 1}`,
      }))),
    });
    application = new Application(env, {
      open: () => database,
      fetch: async () => new Response('{}', {
        status: 200, headers: { 'content-type': 'application/json' },
      }),
    });
    base = await listenForTest(application);
    client = new ApiClient(base, (input, init) => fetch(input, init));
    const signIn = async (email: string): Promise<string> => {
      const answer = await client.adminSignIn({ email, password });
      if (answer.status === 'signed_in') return answer.token;
      if (answer.status !== 'enroll') throw new Error(`Unexpected sign-in: ${answer.status}`);
      const code = await new TotpVerifier(nodeHmacSha1).code(answer.secret, new Date());
      return (await client.adminEnroll(answer.ticket, code)).token;
    };
    editor = await signIn('editor@example.com');
    finance = await signIn('finance@example.com');
    support = await signIn('agent@example.com');
  }, 120_000);

  afterAll(async () => {
    await application.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('037/AC-001.1 refuses other roles and calls without a session, on reads and writes', async () => {
    const denied = { status: 403, code: 'role_denied', fields: [] };
    const answers = await Promise.all([support, finance].flatMap((token) => [
      client.adminRecipes(token),
      client.adminRecipe(token, idOf(1)),
      client.adminRecipeImpact(token, idOf(1)),
      client.adminDecideRecipe(token, idOf(1), { revision: 0, decision: 'approve' }),
      client.adminUndoRecipe(token, idOf(1), 0),
      client.adminCheckPreparation(token, idOf(1), []),
      client.adminPrepareRecipe(token, idOf(1), {
        revision: 0, steps: [{ text: 'Grelhe o tofu.', minutes: null }], approve: false,
      }),
    ].map(failure)));
    expect(answers).toEqual(Array.from({ length: 14 }, () => denied));
    expect((await failure(client.adminRecipes('nobody'))).status).toBe(401);
  });

  it('037/AC-002.1 037/AC-002.2 lists every state, and finds a food without its accent', async () => {
    const all = await client.adminRecipes(editor);
    expect(states(all.counts)).toEqual({ reread: 7, blocked: 1 });
    expect(all.recipes.find(({ id }) => id === idOf(8)))
      .toMatchObject({ state: 'blocked', published: false });
    const found = await client.adminRecipes(editor, {
      q: 'brocolis', state: 'reread', occasion: 'meal', diet: 'vegana',
    });
    expect(found.recipes.map(({ name }) => name)).toEqual(['Prato 2', 'Prato 7']);
    expect((await read(8)).broken?.reason).toBe('energy');
    expect((await read(7)).notes).toEqual(['O preparo não diz que o tofu é cru.']);
  });

  it('037/AC-007.3 037/AC-008.1 037/AC-028.1 names what is wrong and saves nothing', async () => {
    const before = await read(7);
    const { revision } = before;
    expect(await failure(client.adminDecideRecipe(editor, idOf(7), {
      revision, decision: 'correct', note: ' a ',
    }))).toEqual({ status: 400, code: 'validation_failed', fields: ['note'] });
    // An approval needs no note, and one that comes with it is measured too.
    const answers = await Promise.all(['a', 'a'.repeat(1001)].map((note) => (
      failure(client.adminDecideRecipe(editor, idOf(7), { revision, decision: 'approve', note }))
    )));
    expect(answers).toEqual(Array.from({ length: 2 }, () => (
      { status: 400, code: 'validation_failed', fields: ['note'] }
    )));
    expect(await failure(client.adminPrepareRecipe(editor, idOf(7), {
      revision, steps: [], approve: false,
    }))).toEqual({ status: 400, code: 'validation_failed', fields: ['steps'] });
    expect(await failure(client.adminDecideRecipe(editor, idOf(8), {
      revision: (await read(8)).revision, decision: 'approve',
    }))).toMatchObject({ status: 422, code: 'recipe_rule', fields: ['energy', expect.any(String)] });
    expect((await failure(client.adminRecipe(editor, 'nada'))).status).toBe(404);
    expect((await failure(client.adminUndoRecipe(editor, 'nada', 0))).status).toBe(404);
    expect((await failure(client.adminRecipe(editor, idOf(9)))).status).toBe(404);
    expect((await failure(client.adminCheckPreparation(editor, idOf(9), []))).status).toBe(404);
    const wrong = await fetch(`${base}/v1/admin/recipes?state=nada`, {
      headers: { authorization: `Bearer ${editor}` },
    });
    expect([wrong.status, await wrong.json()])
      .toEqual([400, { code: 'validation_failed', fields: ['state'] }]);
    expect(await read(7)).toEqual(before);
  });

  it('037/AC-013.1 037/AC-016.1 saves the operator of the session, on the version on screen', async () => {
    const { revision } = await read(7);
    const forged = {
      revision, decision: 'approve' as const, note: 'a'.repeat(1000), reviewer: 'Outra Pessoa',
    };
    const saved = await client.adminDecideRecipe(editor, idOf(7), forged);
    expect(saved).toEqual({ revision: revision + 1, state: 'approved' });
    expect((await read(7)).history[0]).toMatchObject({
      kind: 'approve', operator: 'editor@example.com',
    });
    expect(await failure(client.adminDecideRecipe(editor, idOf(7), forged)))
      .toEqual({ status: 409, code: 'changed', fields: [] });
    expect(await client.adminUndoRecipe(editor, idOf(7), saved.revision))
      .toEqual({ revision: revision + 2, state: 'reread' });
  });

  it('037/AC-025.1 037/AC-026.1 names the food without a step, and saves the preparation', async () => {
    const steps = [{ text: 'Grelhe o tofu cru.', minutes: 9 }];
    expect(await client.adminCheckPreparation(editor, idOf(7), steps.map(({ text }) => text)))
      .toEqual(['Brócolis']);
    const { revision } = await read(7);
    expect(await failure(client.adminPrepareRecipe(editor, idOf(7), {
      revision, steps, approve: true,
    }))).toEqual({ status: 422, code: 'recipe_rule', fields: ['steps', 'Brócolis'] });
    const whole = [...steps, { text: 'Sirva com o brócolis.', minutes: null }];
    expect(await client.adminPrepareRecipe(editor, idOf(7), {
      revision, steps: whole, approve: true,
    })).toEqual({ revision: revision + 1, state: 'approved' });
    const after: RecipeReviewDetailView = await read(7);
    expect(after.content.steps).toEqual(whole);
    expect(after.writtenBy).toBe('editor@example.com');
  });

  it('037/AC-010.1 037/AC-011.1 names the menu day, and hides a day that lost a dish', async () => {
    const { days, diets } = await client.adminRecipeImpact(editor, idOf(2));
    expect(days).toEqual([{
      diet: 'vegana',
      dietName: 'Vegana',
      dayKind: 'rest',
      occasion: 'meal',
      options: [{ id: idOf(7), name: 'Prato 7', calories: 580 }],
    }]);
    expect(diets).toEqual([{ slug: 'vegana', name: 'Vegana', left: 6 }]);
    const member = '66666666-6666-4666-8666-666666666666';
    await database.query(
      `INSERT INTO groups (id, group_id) VALUES ('${member}', '${member}');
       INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
         ('${member}', '${member}', 'member@example.com', 'UTC', now())`,
    );
    const menu = async () => (await new PostgresDietStore(database).menus(member, 'vegana'))
      .map(({ recipe }) => recipe.name);
    expect(await menu()).toHaveLength(6);
    const refused = await client.adminDecideRecipe(editor, idOf(2), {
      revision: (await read(2)).revision, decision: 'refuse', note: 'Repete outro prato.',
    });
    expect(await menu()).toEqual([]);
    expect(await failure(client.adminUndoRecipe(editor, idOf(2), refused.revision)))
      .toMatchObject({ status: 409, code: 'changed' });
    const back = await client.adminDecideRecipe(editor, idOf(2), {
      revision: refused.revision, decision: 'approve',
    });
    expect(await menu()).toHaveLength(6);
    await client.adminDecideRecipe(editor, idOf(2), {
      revision: back.revision,
      decision: 'refuse',
      note: 'Repete outro prato.',
      replacements: [{ diet: 'vegana', dayKind: 'rest', recipeId: idOf(7) }],
    });
    expect(await menu()).toContain('Prato 7');
  });
});
