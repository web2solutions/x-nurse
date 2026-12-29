import { OperatorPermission, type GuideRecommendations, type StoredRecommendation } from '@x-nurse/application';
import { recommendationInputSchema } from '@x-nurse/contracts';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

type OperatorSession = { id: string; roles: string[] };

const view = (row: StoredRecommendation) => ({
  id: row.id,
  published: row.published,
  textPt: row.textPt,
  textEn: row.textEn,
  populationPt: row.populationPt,
  populationEn: row.populationEn,
  evidenceKindPt: row.evidenceKindPt,
  evidenceKindEn: row.evidenceKindEn,
  citationId: row.citationId,
  citation: row.citation === null ? null : {
    id: row.citation.id,
    citationClass: row.citation.citationClass,
    title: row.citation.title,
    journal: row.citation.journal,
    year: row.citation.year,
    publicId: row.citation.publicId,
  },
});

/** Operator and public reads of 005/FR-026 recommendations. */
export default class RecommendationController {
  readonly #desk: GuideRecommendations;

  readonly #operators: { session(token: string): Promise<OperatorSession | null> };

  constructor(
    desk: GuideRecommendations,
    operators: { session(token: string): Promise<OperatorSession | null> },
  ) {
    this.#desk = desk;
    this.#operators = operators;
  }

  listProduct(request: ApiRequest): Promise<ApiResponse> {
    return this.#list(request, { kind: 'product', id: request.params?.id ?? '' });
  }

  listArticle(request: ApiRequest): Promise<ApiResponse> {
    return this.#list(request, { kind: 'article', id: request.params?.id ?? '' });
  }

  saveProduct(request: ApiRequest): Promise<ApiResponse> {
    return this.#save(request, { kind: 'product', id: request.params?.id ?? '' });
  }

  saveArticle(request: ApiRequest): Promise<ApiResponse> {
    return this.#save(request, { kind: 'article', id: request.params?.id ?? '' });
  }

  removeProduct(request: ApiRequest): Promise<ApiResponse> {
    return this.#remove(request, { kind: 'product', id: request.params?.id ?? '' });
  }

  removeArticle(request: ApiRequest): Promise<ApiResponse> {
    return this.#remove(request, { kind: 'article', id: request.params?.id ?? '' });
  }

  async publicProduct(request: ApiRequest): Promise<ApiResponse> {
    const recommendations = await this.#desk.publicForProduct(request.params?.id ?? '');
    return { status: 200, body: { recommendations: recommendations.map(view) } };
  }

  async publicArticle(request: ApiRequest): Promise<ApiResponse> {
    const recommendations = await this.#desk.publicForArticle(request.params?.slug ?? '');
    return { status: 200, body: { recommendations: recommendations.map(view) } };
  }

  #list(
    request: ApiRequest,
    owner: { kind: 'product'; id: string } | { kind: 'article'; id: string },
  ): Promise<ApiResponse> {
    return this.#operator(request, 'catalog:read', async () => {
      const [recommendations, citations] = await Promise.all([
        this.#desk.list(owner),
        this.#desk.citations(owner),
      ]);
      return {
        status: 200,
        body: {
          recommendations: recommendations.map(view),
          citations: citations.map((citation) => ({
            id: citation.id,
            citationClass: citation.citationClass,
            title: citation.title,
            journal: citation.journal,
            year: citation.year,
            publicId: citation.publicId,
          })),
        },
      };
    });
  }

  #save(
    request: ApiRequest,
    owner: { kind: 'product'; id: string } | { kind: 'article'; id: string },
  ): Promise<ApiResponse> {
    const input = recommendationInputSchema.safeParse(request.body);
    if (!input.success) {
      return Promise.resolve(fail(400, 'validation_failed'));
    }
    return this.#operator(request, 'catalog:write', async () => {
      const result = await this.#desk.save(owner, input.data);
      if (result.status === 'not_found') {
        return fail(404, 'not_found');
      }
      if (result.status === 'refused') {
        return fail(400, result.reason);
      }
      return { status: 201, body: view(result.value) };
    });
  }

  #remove(
    request: ApiRequest,
    owner: { kind: 'product'; id: string } | { kind: 'article'; id: string },
  ): Promise<ApiResponse> {
    return this.#operator(request, 'catalog:write', async () => {
      const result = await this.#desk.remove(owner, request.params?.recommendation ?? '');
      if (result.status === 'not_found') {
        return fail(404, 'not_found');
      }
      return { status: 204, body: null };
    });
  }

  async #operator(
    request: ApiRequest,
    action: 'catalog:write' | 'catalog:read',
    work: () => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#operators.session(token) : null;
    if (session) request.identify?.(session.id);
    if (!session) {
      return fail(401, 'session_ended');
    }
    if (!OperatorPermission.allows(session.roles, action)) {
      return fail(403, 'role_denied');
    }
    return work();
  }
}
