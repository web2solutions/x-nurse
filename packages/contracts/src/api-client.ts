import { z } from 'zod';
import {
  appAuthPaths,
  confirmResponseSchema,
  forgotPasswordResponseSchema,
  meResponseSchema,
  resetPasswordResponseSchema,
  sessionResponseSchema,
  signUpResponseSchema,
  type ForgotPasswordRequest,
  type MeResponse,
  type ResetPasswordRequest,
  type SessionResponse,
  type SignInRequest,
  type SignUpRequest,
} from './auth';
import {
  adminAuthPaths,
  adminMeResponseSchema,
  adminSessionSchema,
  adminSignInResponseSchema,
  type AdminMeResponse,
  type AdminSession,
  type AdminSignInRequest,
  type AdminSignInResponse,
} from './admin-auth';
import ApiFailure from './api-failure';
import {
  auditExportSchema,
  auditPageSchema,
  auditPaths,
  auditQuery,
  type AuditFilterInput,
  type AuditPage,
} from './audit';
import {
  catalogPath,
  catalogPaths,
  categoryListSchema,
  categorySchema,
  productListSchema,
  productSchema,
  type Category,
  type CategoryInput,
  type Lifecycle,
  type Product,
  type ProductInput,
  type ProductType,
} from './catalog';
import { healthResponseSchema, type HealthResponse } from './health';
import {
  inventoryItemSchema,
  inventoryListSchema,
  inventoryPaths,
  type InventoryItem,
  type NewItem,
} from './inventory';
import {
  batchResultSchema,
  doseSchema,
  protocolListSchema,
  protocolSchema,
  schedulePaths,
  todaySchema,
  type Dose,
  type NewProtocol,
  type Protocol,
  type Today,
} from './schedule';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const failureSchema = z.object({
  code: z.string(),
  fields: z.array(z.string()).default([]),
});

/** The only way a frontend reaches the API: typed calls validated against the contracts. */
export default class ApiClient {
  readonly #baseUrl: string;

  readonly #fetch: FetchLike;

  constructor(baseUrl: string, fetchImpl: FetchLike) {
    this.#baseUrl = baseUrl.replace(/\/$/u, '');
    this.#fetch = fetchImpl;
  }

  /** The health answer, also when the API reports the database as unavailable (status 503). */
  async health(): Promise<HealthResponse> {
    const response = await this.#fetch(`${this.#baseUrl}/v1/health`, {
      headers: { accept: 'application/json' },
      credentials: 'include',
    });
    if (!response.ok && response.status !== 503) {
      throw new Error(`Health check failed with HTTP ${response.status}`);
    }
    return healthResponseSchema.parse(await response.json());
  }

  async signUp(input: SignUpRequest): Promise<void> {
    signUpResponseSchema.parse(await this.#post(appAuthPaths.signUp, input));
  }

  async confirm(token: string): Promise<void> {
    confirmResponseSchema.parse(await this.#post(appAuthPaths.confirm, { token }));
  }

  async signIn(input: SignInRequest): Promise<SessionResponse> {
    return sessionResponseSchema.parse(await this.#post(appAuthPaths.signIn, input));
  }

  /** Asks for a recovery link; the answer is the same for unknown addresses. */
  async forgotPassword(input: ForgotPasswordRequest): Promise<void> {
    forgotPasswordResponseSchema.parse(await this.#post(appAuthPaths.forgotPassword, input));
  }

  /** Sets the new password of a recovery link; old sessions end on the server (002/FR-030). */
  async resetPassword(input: ResetPasswordRequest): Promise<void> {
    resetPasswordResponseSchema.parse(await this.#post(appAuthPaths.resetPassword, input));
  }

  /** Renews the session from the HttpOnly cookie; the browser sends it, scripts never see it. */
  async renew(): Promise<SessionResponse> {
    return sessionResponseSchema.parse(await this.#post(appAuthPaths.renew, {}));
  }

  async signOut(): Promise<void> {
    await this.#post(appAuthPaths.signOut, {});
  }

  async me(accessToken: string): Promise<MeResponse> {
    return meResponseSchema.parse(await this.#call(appAuthPaths.me, {
      headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
    }));
  }

  async adminSignIn(input: AdminSignInRequest): Promise<AdminSignInResponse> {
    return adminSignInResponseSchema.parse(await this.#post(adminAuthPaths.signIn, input));
  }

  async adminEnroll(ticket: string, code: string): Promise<AdminSession> {
    return adminSessionSchema.parse(await this.#post(adminAuthPaths.enroll, { ticket, code }));
  }

  async adminMe(token: string): Promise<AdminMeResponse> {
    return adminMeResponseSchema.parse(await this.#call(adminAuthPaths.me, {
      headers: { accept: 'application/json', authorization: `Bearer ${token}` },
    }));
  }

  async adminSignOut(token: string): Promise<void> {
    await this.#post(adminAuthPaths.signOut, {}, { authorization: `Bearer ${token}` });
  }

  async adminCategories(token: string): Promise<Category[]> {
    const body = await this.#get(catalogPaths.adminCategories, token);
    return categoryListSchema.parse(body).categories;
  }

  async adminCreateCategory(token: string, input: CategoryInput): Promise<Category> {
    const body = await this.#post(catalogPaths.adminCategories, input, ApiClient.#bearer(token));
    return categorySchema.parse(body);
  }

  async adminProducts(
    token: string,
    filter: { type?: ProductType; lifecycle?: Lifecycle } = {},
  ): Promise<Product[]> {
    const query = new URLSearchParams(filter as Record<string, string>).toString();
    const base = catalogPaths.adminProducts;
    const path = query === '' ? base : `${base}?${query}`;
    return productListSchema.parse(await this.#get(path, token)).products;
  }

  async adminProduct(token: string, id: string): Promise<Product> {
    const body = await this.#get(catalogPath(catalogPaths.adminProduct, { id }), token);
    return productSchema.parse(body);
  }

  async adminCreateProduct(token: string, input: ProductInput): Promise<Product> {
    const body = await this.#post(catalogPaths.adminProducts, input, ApiClient.#bearer(token));
    return productSchema.parse(body);
  }

  async adminUpdateProduct(token: string, id: string, input: ProductInput): Promise<Product> {
    return productSchema.parse(await this.#post(
      catalogPath(catalogPaths.adminProduct, { id }),
      input,
      ApiClient.#bearer(token),
      'PUT',
    ));
  }

  async adminPublish(token: string, id: string): Promise<Product> {
    const path = catalogPath(catalogPaths.adminPublish, { id });
    return productSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async adminArchive(token: string, id: string): Promise<Product> {
    const path = catalogPath(catalogPaths.adminArchive, { id });
    return productSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  /** One page of the audit trail (003/FR-018); the backend scopes it to the operator's role. */
  async adminAudit(token: string, filter: AuditFilterInput = {}): Promise<AuditPage> {
    const query = auditQuery(filter);
    const path = query === '' ? auditPaths.adminAudit : `${auditPaths.adminAudit}?${query}`;
    return auditPageSchema.parse(await this.#get(path, token));
  }

  /** The filtered audit trail as CSV (003/FR-018), downloaded by the caller. */
  async adminAuditExport(token: string, filter: AuditFilterInput = {}): Promise<string> {
    const query = auditQuery(filter);
    const path = query === '' ? auditPaths.adminAuditExport : `${auditPaths.adminAuditExport}?${query}`;
    return auditExportSchema.parse(await this.#get(path, token)).csv;
  }

  async publicProducts(type?: ProductType): Promise<Product[]> {
    const path = type ? `${catalogPaths.publicProducts}?type=${type}` : catalogPaths.publicProducts;
    return productListSchema.parse(await this.#get(path)).products;
  }

  /** A published product, or null when no published product has this slug. */
  async publicProduct(slug: string): Promise<Product | null> {
    try {
      const body = await this.#get(catalogPath(catalogPaths.publicProduct, { slug }));
      return productSchema.parse(body);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 404) {
        return null;
      }
      throw failure;
    }
  }

  async publicCategories(): Promise<Category[]> {
    return categoryListSchema.parse(await this.#get(catalogPaths.publicCategories)).categories;
  }

  async inventory(token: string, archived = false): Promise<InventoryItem[]> {
    const path = archived ? inventoryPaths.archive : inventoryPaths.items;
    return inventoryListSchema.parse(await this.#get(path, token)).items;
  }

  async addItem(token: string, input: NewItem): Promise<InventoryItem> {
    const body = await this.#post(inventoryPaths.items, input, ApiClient.#bearer(token));
    return inventoryItemSchema.parse(body);
  }

  async reconstitute(
    token: string,
    id: string,
    input: { volumeMl: number; day?: string | null },
  ): Promise<InventoryItem> {
    return this.#itemAction(token, inventoryPaths.reconstitute, id, input);
  }

  async openItem(token: string, id: string): Promise<InventoryItem> {
    return this.#itemAction(token, inventoryPaths.open, id, {});
  }

  async useItem(token: string, id: string, amountMg: number): Promise<InventoryItem> {
    return this.#itemAction(token, inventoryPaths.use, id, { amountMg });
  }

  async finishItem(token: string, id: string): Promise<InventoryItem> {
    return this.#itemAction(token, inventoryPaths.finish, id, {});
  }

  async protocols(token: string): Promise<Protocol[]> {
    return protocolListSchema.parse(await this.#get(schedulePaths.protocols, token)).protocols;
  }

  async addProtocol(token: string, input: NewProtocol): Promise<Protocol> {
    const body = await this.#post(schedulePaths.protocols, input, ApiClient.#bearer(token));
    return protocolSchema.parse(body);
  }

  async editProtocol(token: string, id: string, input: NewProtocol): Promise<Protocol> {
    const path = catalogPath(schedulePaths.protocol, { id });
    return protocolSchema.parse(await this.#post(path, input, ApiClient.#bearer(token), 'PATCH'));
  }

  /** Pauses, resumes, or completes a protocol. */
  async protocolState(
    token: string,
    id: string,
    action: 'pause' | 'resume' | 'complete',
  ): Promise<Protocol> {
    const path = catalogPath(schedulePaths[action], { id });
    return protocolSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async today(token: string): Promise<Today> {
    return todaySchema.parse(await this.#get(schedulePaths.today, token));
  }

  /** Confirms, rejects, or undoes a dose. */
  async decideDose(token: string, id: string, action: 'confirm' | 'reject' | 'undo'): Promise<Dose> {
    const path = catalogPath(schedulePaths[action], { id });
    return doseSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async editDose(
    token: string,
    id: string,
    input: { doseMg: number; unit: 'mg'; note?: string | null },
  ): Promise<Dose> {
    const path = catalogPath(schedulePaths.dose, { id });
    return doseSchema.parse(await this.#post(path, input, ApiClient.#bearer(token), 'PATCH'));
  }

  async recordBatch(
    token: string,
    input: { itemId: string; amountsMg: number[] },
  ): Promise<{ deductedMg: number; confirmed: boolean }> {
    const body = await this.#post(schedulePaths.batch, input, ApiClient.#bearer(token));
    return batchResultSchema.parse(body);
  }

  async #itemAction(
    token: string,
    path: string,
    id: string,
    body: unknown,
  ): Promise<InventoryItem> {
    const url = catalogPath(path, { id });
    return inventoryItemSchema.parse(await this.#post(url, body, ApiClient.#bearer(token)));
  }

  #get(path: string, token?: string): Promise<unknown> {
    return this.#call(path, {
      headers: { accept: 'application/json', ...(token ? ApiClient.#bearer(token) : {}) },
    });
  }

  static #bearer(token: string): Record<string, string> {
    return { authorization: `Bearer ${token}` };
  }

  #post(
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
    method = 'POST',
  ): Promise<unknown> {
    return this.#call(path, {
      method,
      headers: { accept: 'application/json', 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  }

  async #call(path: string, init: RequestInit): Promise<unknown> {
    const url = `${this.#baseUrl}${path}`;
    const response = await this.#fetch(url, { ...init, credentials: 'include' });
    const text = await response.text();
    const body: unknown = text === '' ? null : JSON.parse(text);
    if (!response.ok) {
      const failure = failureSchema.safeParse(body);
      throw failure.success
        ? new ApiFailure(response.status, failure.data.code, failure.data.fields)
        : new ApiFailure(response.status, 'unexpected', []);
    }
    return body;
  }
}
