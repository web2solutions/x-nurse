import { createHash } from 'node:crypto';
import type { Sequelize } from 'sequelize';
import { z } from 'zod';
import {
  CloseAccount,
  CycleBoard,
  ExerciseVideo,
  MemberWriting,
  RecordCitations,
  SaveCycleEstimate,
  TrainingRank,
  OperatorPermission,
  type CustomerSessions,
  type MemberPost,
  type PostStore,
} from '@x-nurse/application';
import { type LocalCustomerCustody, PostgresCoachStore } from '@x-nurse/adapters';
import { closeAccountRequestSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const estimateInput = z.object({
  doseText: z.string().nullable().optional(),
  frequencyText: z.string().nullable().optional(),
  durationText: z.string().nullable().optional(),
  vialText: z.string().nullable().optional(),
  reconstitutedText: z.string().nullable().optional(),
  priceUsd: z.number().nullable().optional(),
  secondPriceUsd: z.number().nullable().optional(),
  compoundName: z.string().nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
});

const citationDraft = z.object({
  chemicalKey: z.string().nullable(),
  citationClass: z.enum(['pubchem', 'pubmed', 'publication', 'community']),
  title: z.string(),
  year: z.number().int().nullable(),
  journal: z.string().nullable(),
  publicId: z.string().nullable(),
  fact: z.string(),
  pubchemCid: z.string().nullable(),
});

const videoInput = z.object({
  contentType: z.enum(['video/mp4', 'video/webm']),
  sha256: z.string(),
  bodyBase64: z.string().min(1),
});

const postInput = z.object({
  area: z.enum(['looksmaxxing', 'blog']),
  title: z.string(),
  body: z.string(),
});

const postRevision = z.object({
  title: z.string(),
  body: z.string(),
});

type OperatorSession = { id: string; roles: string[] };

type CoachDeps = {
  sequelize: Sequelize;
  gate: CustomerGate;
  sessions: CustomerSessions;
  operators: { session(token: string): Promise<OperatorSession | null> };
  custody?: LocalCustomerCustody | null;
};

/** Routes for the x-coach items that are in scope on this branch. */
export default class CoachController {
  readonly #deps: CoachDeps;

  constructor(deps: CoachDeps) {
    this.#deps = deps;
  }

  rank(request: ApiRequest): Promise<ApiResponse> {
    return this.#deps.gate.run(request, async () => {
      const rows = await new TrainingRank(this.#store()).list();
      return { status: 200, body: { rows } };
    });
  }

  cycleBoard(request: ApiRequest): Promise<ApiResponse> {
    return this.#deps.gate.run(request, async (customer) => {
      const board = await this.#store().board(customer.accountId, customer.memberId);
      return { status: 200, body: CycleBoard.body(board) };
    });
  }

  savedEstimates(request: ApiRequest): Promise<ApiResponse> {
    return this.#deps.gate.run(request, async (customer) => {
      const rows = await this.#store().listEstimates(customer.accountId);
      return {
        status: 200,
        body: {
          estimates: rows.map((row) => ({
            id: String(row.id),
            lowAmountMg: String(row.amount_mg),
            lowVials: Number(row.vials),
            lowCostUsd: String(row.cost_usd),
            lowPriceUsed: row.price_used === 'second' ? 'second' : 'primary',
            highAmountMg: String(row.high_amount_mg),
            highVials: Number(row.high_vials),
            highCostUsd: String(row.high_cost_usd),
            highPriceUsed: row.high_price_used === 'second' ? 'second' : 'primary',
            notice: String(row.notice),
            createdAt: new Date(String(row.created_at)).toISOString(),
            productName: row.product_name === null || row.product_name === undefined
              ? null
              : String(row.product_name),
          })),
        },
      };
    });
  }

  cyclePreview(request: ApiRequest): Promise<ApiResponse> {
    const input = estimateInput.safeParse(request.body);
    if (!input.success) {
      return Promise.resolve(fail(400, 'validation_failed'));
    }
    return this.#deps.gate.run(request, async () => {
      const result = CycleBoard.preview(CycleBoard.input({
        doseText: input.data.doseText ?? null,
        frequencyText: input.data.frequencyText ?? null,
        durationText: input.data.durationText ?? null,
        vialText: input.data.vialText ?? null,
        reconstitutedText: input.data.reconstitutedText ?? null,
        priceUsd: input.data.priceUsd ?? null,
        secondPriceUsd: input.data.secondPriceUsd ?? null,
        compoundName: input.data.compoundName ?? null,
      }));
      if (result.status !== 'estimated') {
        return { status: 200, body: result };
      }
      return {
        status: 200,
        body: {
          status: 'estimated',
          label: result.value.label,
          notice: result.value.notice,
          low: result.value.low,
          high: result.value.high,
        },
      };
    });
  }

  cycleEstimate(request: ApiRequest): Promise<ApiResponse> {
    const input = estimateInput.safeParse(request.body);
    if (!input.success) {
      return Promise.resolve(fail(400, 'validation_failed'));
    }
    return this.#deps.gate.run(request, async (customer) => {
      const result = await new SaveCycleEstimate({
        save: (row) => this.#store().saveEstimate(row),
      }).run(
        customer.accountId,
        CycleBoard.input({
          doseText: input.data.doseText ?? null,
          frequencyText: input.data.frequencyText ?? null,
          durationText: input.data.durationText ?? null,
          vialText: input.data.vialText ?? null,
          reconstitutedText: input.data.reconstitutedText ?? null,
          priceUsd: input.data.priceUsd ?? null,
          secondPriceUsd: input.data.secondPriceUsd ?? null,
          compoundName: input.data.compoundName ?? null,
        }),
        input.data.productId ?? null,
      );
      if (result.status !== 'estimated') {
        return { status: 200, body: result };
      }
      return {
        status: 201,
        body: {
          status: 'estimated',
          label: result.value.label,
          notice: result.value.notice,
          low: result.value.low,
          high: result.value.high,
        },
      };
    });
  }

  memberCitations(request: ApiRequest): Promise<ApiResponse> {
    return this.#deps.gate.run(request, async (customer) => ({
      status: 200,
      body: {
        citations: await this.#store().listCitationsForMember(customer.accountId, request.params?.id ?? ''),
      },
    }));
  }

  adminListCitations(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, 'catalog:read', async () => ({
      status: 200,
      body: { citations: await this.#store().listCitations(request.params?.id ?? '') },
    }));
  }

  adminCitations(request: ApiRequest): Promise<ApiResponse> {
    const input = z.object({ citations: z.array(citationDraft) }).safeParse(request.body);
    if (!input.success) {
      return Promise.resolve(fail(400, 'validation_failed'));
    }
    return this.#operator(request, 'catalog:write', async () => {
      const result = await new RecordCitations({
        save: (productId, citation) => this.#store().saveCitation(productId, citation),
        list: (productId) => this.#store().listCitations(productId),
      }).record(request.params?.id ?? '', input.data.citations);
      return { status: 200, body: result };
    });
  }

  publicExerciseVideo(request: ApiRequest): Promise<ApiResponse> {
    return this.#store().videoByName(request.params?.name ?? '').then((state) => (
      state === null ? fail(404, 'not_found') : { status: 200, body: state }
    ));
  }

  publicCitations(request: ApiRequest): Promise<ApiResponse> {
    return this.#store().listPublicCitations(request.params?.id ?? '').then((citations) => ({
      status: 200,
      body: { citations },
    }));
  }

  exerciseVideo(request: ApiRequest): Promise<ApiResponse> {
    return this.#deps.gate.run(request, async () => ({
      status: 200,
      body: await this.#videos().read(request.params?.id ?? ''),
    }));
  }

  adminExerciseVideo(request: ApiRequest): Promise<ApiResponse> {
    const input = videoInput.safeParse(request.body);
    if (!input.success) {
      return Promise.resolve(fail(400, 'validation_failed'));
    }
    return this.#operator(request, 'catalog:write', async () => {
      const body = Buffer.from(input.data.bodyBase64, 'base64');
      const result = await this.#videos().store(request.params?.id ?? '', {
        contentType: input.data.contentType,
        sha256: input.data.sha256,
        byteLength: body.byteLength,
        body,
      });
      return result.status === 'ok'
        ? { status: 201, body: { status: 'ok' } }
        : fail(400, result.reason);
    });
  }

  posts(request: ApiRequest): Promise<ApiResponse> {
    const area = request.query.get('area') === 'blog' ? 'blog' : 'looksmaxxing';
    return this.#deps.gate.run(request, async (customer) => {
      // 011: the screen reads "texts stored in your account", so the list is scoped to
      // the requester; the store's area-wide list is a store concern, not the route's.
      const posts = (await new MemberWriting(this.#posts()).list(area))
        .filter((post) => post.accountId === customer.accountId);
      return {
        status: 200,
        body: { posts: posts.map((post) => CoachController.#postBody(post)) },
      };
    });
  }

  writePost(request: ApiRequest): Promise<ApiResponse> {
    const input = postInput.safeParse(request.body);
    if (!input.success) {
      return Promise.resolve(fail(400, 'validation_failed'));
    }
    return this.#deps.gate.run(request, async (customer) => {
      const result = await new MemberWriting(this.#posts()).write(
        customer.accountId,
        input.data.area,
        input.data.title,
        input.data.body,
      );
      if (result.status === 'refused') {
        return fail(400, result.reason);
      }
      return { status: 201, body: CoachController.#postBody(result.post) };
    });
  }

  revisePost(request: ApiRequest): Promise<ApiResponse> {
    const input = postRevision.safeParse(request.body);
    if (!input.success) {
      return Promise.resolve(fail(400, 'validation_failed'));
    }
    return this.#deps.gate.run(request, async (customer) => {
      const result = await new MemberWriting(this.#posts()).revise(
        customer.accountId,
        request.params?.id ?? '',
        input.data.title,
        input.data.body,
      );
      if (result.status === 'not_found') {
        return fail(404, 'not_found');
      }
      if (result.status === 'refused') {
        return fail(400, result.reason);
      }
      return { status: 200, body: CoachController.#postBody(result.post) };
    });
  }

  removePost(request: ApiRequest): Promise<ApiResponse> {
    return this.#deps.gate.run(request, async (customer) => {
      const result = await new MemberWriting(this.#posts()).remove(
        customer.accountId,
        request.params?.id ?? '',
      );
      return result.status === 'ok'
        ? { status: 204, body: null }
        : fail(404, 'not_found');
    });
  }

  closeAccount(request: ApiRequest): Promise<ApiResponse> {
    return this.#deps.gate.run(request, async (customer) => {
      const parsed = closeAccountRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return fail(400, 'validation_failed');
      }
      if (await this.#deps.sessions.confirmSensitive(customer.accountId, parsed.data) !== 'ok') {
        return fail(403, 'reauth_failed');
      }
      const result = await new CloseAccount(this.#store()).close(
        customer.accountId,
        customer.accountId,
      );
      return CoachController.#closed(result);
    });
  }

  supportCloseAccount(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, 'deletion:write', async (operator) => {
      const result = await new CloseAccount(this.#store()).close(
        request.params?.id ?? '',
        operator.id,
      );
      return CoachController.#closed(result);
    });
  }

  #store(): PostgresCoachStore {
    return new PostgresCoachStore(this.#deps.sequelize, this.#deps.custody ?? null);
  }

  #videos(): ExerciseVideo {
    const store = this.#store();
    return new ExerciseVideo({
      find: (exerciseId) => store.find(exerciseId),
      save: (exerciseId, video) => store.saveVideo(exerciseId, video),
    }, (body) => createHash('sha256').update(body).digest('hex'));
  }

  #posts(): PostStore {
    const store = this.#store();
    return {
      nextId: () => store.postId(),
      save: (post) => store.savePost(post),
      list: (area) => store.listPosts(area),
      find: (id) => store.findPost(id),
      replace: (post) => store.replacePost(post),
      remove: (accountId, id) => store.removePost(accountId, id),
    };
  }

  static #postBody(post: MemberPost) {
    return {
      id: post.id,
      area: post.area,
      title: post.title,
      body: post.body,
      createdAt: post.createdAt.toISOString(),
    };
  }

  async #operator(
    request: ApiRequest,
    action: 'catalog:write' | 'catalog:read' | 'deletion:write',
    work: (operator: OperatorSession) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#deps.operators.session(token) : null;
    if (session) request.identify?.(session.id);
    if (!session) {
      return fail(401, 'session_ended');
    }
    if (!OperatorPermission.allows(session.roles, action)) {
      return fail(403, 'role_denied');
    }
    return work(session);
  }

  static #closed(result: Awaited<ReturnType<CloseAccount['close']>>): ApiResponse {
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    if (result.status === 'refused') {
      return fail(409, result.reason);
    }
    return {
      status: 200,
      body: { deletedGroup: result.deletedGroup, ownerAccountId: result.ownerAccountId },
    };
  }
}
