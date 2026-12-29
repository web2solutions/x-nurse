import { z } from 'zod';
import {
  accountSessionListSchema,
  appAuthPaths,
  changePasswordResponseSchema,
  confirmResponseSchema,
  csrfCookieName,
  csrfHeaderName,
  operatorCsrfCookieName,
  forgotPasswordResponseSchema,
  meResponseSchema,
  languageResponseSchema,
  changeEmailResponseSchema,
  confirmEmailChangeResponseSchema,
  resetPasswordResponseSchema,
  sessionProbeSchema,
  sessionResponseSchema,
  signUpResponseSchema,
  type AccountSession,
  type ChangePasswordRequest,
  type ForgotPasswordRequest,
  type MeResponse,
  type LanguageRequest,
  type LanguageResponse,
  type ResetPasswordRequest,
  type SessionProbe,
  type SessionResponse,
  type GoogleSignInRequest,
  type SignInRequest,
  type SignUpRequest,
} from './auth';
import {
  attendanceListSchema, attendancePaths, attendanceViewSchema, type AttendanceView,
} from './attendance';
import {
  adminAuthPaths,
  adminMeResponseSchema,
  adminRemoveFactorResponseSchema,
  adminSessionSchema,
  adminSignInResponseSchema,
  type AdminMeResponse,
  type AdminSession,
  type AdminRemoveFactorRequest,
  type AdminSignInRequest,
  type AdminSignInResponse,
} from './admin-auth';
import {
  adminAccountSearchSchema,
  adminDashboardSchema,
  backofficePaths,
  harmBiSchema,
  nutritionBiSchema,
  pharmacologyBiSchema,
  sportsBiSchema,
  type AdminAccountSearch,
  type AdminDashboard,
  type HarmBi,
  type NutritionBi,
  type PharmacologyBi,
  type SportsBi,
  revealedContentSchema,
  revealMinutesSchema,
  revealOpenedSchema,
  revealsListingSchema,
  supportMailSchema,
  type RevealedContent,
  type RevealKind,
  type RevealOpened,
  type RevealsListingView,
  type SupportMail,
  groupMemberListSchema,
  type GroupMember,
} from './backoffice';
import {
  deletionCreatedSchema, deletionListSchema, deletionPaths, deletionPreviewSchema,
  deletionRequestSchema, type DeletionPreview, type DeletionRequestView,
} from './deletions';
import {
  feedbackEntrySchema, feedbackListSchema, feedbackPaths, feedbackSentSchema,
  type FeedbackEntryView, type FeedbackInputValue, type FeedbackStateValue,
} from './feedback';
import {
  grantedPeopleSchema, grantedSectionViewSchema, grantInvitationSchema, grantListSchema,
  grantReadListSchema, professionalListingSchema, professionalListSchema, professionalMeSchema,
  professionalPaths, waitingAccessListSchema, type GrantedPersonView, type GrantedSectionResponse,
  type GrantInviteInput, type GrantPeriodValue, type GrantReadView, type GrantSectionValue,
  type GrantView, type ProfessionalDecisionInput, type ProfessionalListingView, type ProfessionalMe,
  type ProfessionalRegistrationInput, type ProfessionalStatusValue, type WaitingAccessView,
} from './professional';
import {
  contentCategoryListSchema, contentCategorySchema, contentPaths, editorialEntrySchema,
  editorialListSchema, editorialWriteSchema, publicationListSchema, publicEntryListSchema,
  type CategoryKindValue, type ContentCategoryInput, type ContentCategoryView,
  type EditorialEntryView, type EditorialFieldValues, type EditorialKindValue,
  type PublicEntryView, type PublicationView, pairListSchema, pairPaths,
  type ComparisonPairView, type EditorialWriteView,
} from './content';
import {
  legalDocumentListSchema, legalPaths, legalPublishSchema, type LegalDocumentView,
  type LegalKindValue, type LegalPublishInput,
} from './legal';
import {
  affiliateDetailSchema, affiliateListSchema, affiliatePaths, ownAffiliateSchema,
  type AffiliateDetailView, type AffiliateListView, type CommissionDecisionInput,
  type OwnAffiliateView, type PayoutDecisionInput,
} from './affiliates';
import {
  exchangeRatesSchema, jobListSchema, jobRerunSchema, operationsPaths, sitePagesSchema,
  siteRefreshStatusSchema,
  type ExchangeRatesView, type JobRerunView, type JobStatusView, type ManualRateInput,
  type SitePagesAction, type SitePagesView, type SiteRefreshStateView, type SiteRefreshStatusView,
} from './operations';
import {
  alertPreferenceSchema, alertsPaths, deviceListSchema, feedSchema, pushKeySchema,
  type AlertPreferenceView, type DeviceItemView, type FeedView, type RegisterDeviceInput,
} from './alerts';
import ApiFailure from './api-failure';
import {
  adminOperatorListSchema, adminOperatorSchema, operatorInviteResultSchema, operatorPaths,
  type AdminOperator, type OperatorInviteInput, type OperatorInviteResult, type OperatorRoleName,
} from './operators';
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
  productPublicationListSchema,
  productSchema,
  productProvenanceSchema,
  importRunListSchema,
  provenanceIssueListSchema,
  publishedProductSchema,
  type Category,
  type CategoryInput,
  type CompoundedProductInput,
  type Lifecycle,
  type Product,
  type ProductInput,
  type ProductPublication,
  type ProductType,
  type PublishedProduct,
} from './catalog';
import {
  stackControlSchema, stackListSchema, stackPaths, stackSchema, type Stack, type StackSummary,
  collateralKnowledgeSchema, harmControlContextListSchema, harmControlContextSchema,
  harmControlPaths, productFactListSchema,
  type CollateralKnowledge, type HarmControlContext, type ProductFact,
} from './stacks';
import {
  recipeImpactSchema, recipePreparationCheckSchema, recipeReviewDetailSchema,
  recipeReviewListSchema, recipeReviewPaths, recipeReviewSavedSchema,
  type RecipeDecisionBody, type RecipeImpactView, type RecipePreparationBody,
  type RecipeReviewDetailView, type RecipeReviewFilterInput, type RecipeReviewListView,
  type RecipeReviewSaved,
} from './recipe-review';
import { healthResponseSchema, type HealthResponse } from './health';
import {
  inventoryItemSchema,
  inventoryListSchema,
  inventoryPaths,
  itemProposalSchema,
  type InventoryItem,
  type ItemEdit,
  type ItemProposal,
  type NewItem,
  type NewItemProposal,
} from './inventory';
import {
  groupExportLinkSchema, groupExportPayloadSchema, groupPaths, groupSettingsSchema,
  type GroupSettings,
} from './group';
import { profilePaths, profileSchema, type Profile } from './profile';
import {
  invitationSchema, memberListSchema, memberPaths, memberSchema, type Invitation, type Member,
  type MemberInput,
} from './members';
import {
  adherenceSchema,
  adjustmentListSchema,
  batchResultSchema,
  doseSchema,
  proposalSchema,
  protocolListSchema,
  protocolSchema,
  schedulePaths,
  todaySchema,
  weekSchema,
  windowDecisionSchema,
  windowsListSchema,
  type Adherence,
  type Adjustment,
  type Dose,
  type EditProtocol,
  type NewProtocol,
  type Proposal,
  type Protocol,
  type ProtocolDetail,
  type RoutineWindow,
  type SaveWindows,
  type Today,
  type Week,
} from './schedule';
import {
  addInjectionSiteSchema,
  confirmCombinedSchema,
  injectionSiteListSchema,
  injectionSitePaths,
  injectionSiteSchema,
  type InjectionSite,
} from './injection-site';
import {
  labListSchema,
  labPaths,
  labProposalListSchema,
  labProposalSchema,
  labResultSchema,
  type ConfirmLabProposal,
  type LabProposal,
  type LabResult,
  type NewLabProposal,
  type NewLabResult,
} from './labs';
import {
  currentRateSchema,
  newOrderSchema,
  orderListSchema,
  orderPaths,
  orderSchema,
  spendingSchema,
  type NewOrder,
  type Order,
  type RateView,
  type Spending,
} from './orders';
import {
  addPhotoSchema,
  progressListSchema,
  progressPaths,
  putWeightSchema,
  weightRecordSchema,
  type AddPhoto,
  type ProgressList,
  type PutWeight,
  type WeightRecord,
} from './progress';
import {
  publicCalendarSchema,
  publicProtocolSchema,
  sharedCalendarSchema,
  sharedLinkSchema,
  sharingPaths,
  sharingViewSchema,
  type CalendarToken,
  type ProtocolLink,
  type PublicCalendar,
  type PublicProtocol,
  type SharingView,
} from './sharing';
import {
  citationListSchema,
  coachPaths,
  publicRecommendationListSchema,
  recommendationInputSchema,
  recommendationListSchema,
  recommendationViewSchema,
  cycleBoardSchema,
  cycleEstimateResponseSchema,
  savedEstimateListSchema,
  memberPostListSchema,
  memberPostSchema,
  rankListSchema,
  videoStateSchema,
  type MemberPostView,
  type RankRow,
  type VideoState,
} from './coach';
import {
  adminExerciseListSchema,
  adminExerciseSchema,
  adminProgramListSchema,
  adminProgramSchema,
  catalogListSchema,
  exercisePageSchema,
  followCodeSchema,
  followListSchema,
  followSchema,
  historySchema,
  launchSchema,
  platesSchema,
  postListSchema,
  postSchema,
  postViewSchema,
  commentViewSchema,
  preferencesSchema,
  previousSetSchema,
  programPageSchema,
  publicExerciseCatalogSchema,
  publicProgramCatalogSchema,
  recordsSchema,
  routineListSchema,
  routineSchema,
  sessionSchema,
  setRecordSchema,
  shareSchema,
  sitemapSchema,
  suggestionAcceptSchema,
  suggestionsSchema,
  trainingExportSchema,
  trainingPath,
  trainingPaths,
  volumeSchema,
  weightResultSchema,
  type AdminExercise,
  type AdminProgram,
  type CatalogProgram,
  type ExercisePage,
  type ExercisePatch,
  type Follow,
  type LaunchInput,
  type OpenDraftInput,
  type PlateBreakdownView,
  type PreferencesInput,
  type ProgramPage,
  type ProgramPatch,
  type PublicExerciseCatalog,
  type PublicProgramCatalog,
  type RecordViewRow,
  type Routine,
  type RoutineInput,
  type SetInput,
  type Suggestion,
  type TrainingComment,
  type TrainingExportView,
  type TrainingPost,
  type TrainingPostView,
  type TrainingPreferencesView,
  type TrainingSession,
  type TrainingSetRecord,
  type VolumeView,
} from './training';
import {
  activePlanSchema,
  alternativesSchema,
  catalogSchema,
  performanceSchema,
  planListSchema,
  planPreviewSchema,
  planStatsSchema,
  savedPlanSchema,
  trainerEvolutionSchema,
  trainerPaths,
  trainerTodaySchema,
  type ActivePlan,
  type PlanStatsView,
  type PlanSummaryView,
  type CatalogEntryView,
  type EvolutionBody,
  type FactView,
  type PlanAnswersInput,
  type PlanLineChange,
  type PlanPreview,
  type PlanSaveInput,
  type TodayViewBody,
} from './trainer';
import {
  adminFoodListSchema,
  assessmentViewSchema,
  dietListSchema,
  dietPageSchema,
  dietDaySchema,
  dietRecipeListSchema,
  dietRecipeSchema,
  dietCopySchema,
  dietTagsSchema,
  remindersSchema,
  planAdjustmentSchema,
  planMealResultSchema,
  planCopyResultSchema,
  savedIdSchema, mealTiesSchema,
  waterRemovedSchema,
  planViewSchema,
  nextMealSchema,
  homeFoodsSchema,
  kitchenPageSchema,
  planFillSchema,
  planUnfillSchema,
  type NextMealView,
  type HomeFoodsInput,
  type HomeFoodsView,
  type KitchenPageView,
  type PlanFillView,
  bodyFatViewSchema,
  diaryEntryViewSchema,
  diaryListSchema,
  foodListSchema,
  foodMeasureSchema,
  foodPageSchema,
  foodViewSchema,
  publicDietListSchema,
  publicFoodListSchema,
  measurementViewSchema,
  nutritionExportSchema,
  nutritionPath,
  nutritionPaths,
  nutritionSitemapSchema,
  profileViewSchema,
  provenanceSchema,
  settingsViewSchema,
  targetViewSchema,
  type MealSlot,
  type PlanAdjustment,
  type PlanAdjustmentInput,
  type PlanCopyInput,
  type PlanCopyResult,
  type PlanRestoreInput,
  type PlanMealInput,
  type PlanOutcomeInput,
  type PlanMealResult,
  type PlanPortionsInput,
  type PlanView,
  type ShoppingTickInput,
  type AssessmentInput,
  type DayCheckIn,
  type RemindersView,
  type AssessmentView,
  type DietChoiceInput,
  type DietListView,
  type DietPageView,
  type DietDayView,
  type DietRecipeListView,
  type DietRecipeView,
  type DietTagsInput,
  type BodyFatResultView,
  type ConfirmFoodFieldInput,
  type DiaryEntryView,
  type DiaryLogInput,
  type EstimateInput,
  type FoodDraftInput,
  type FoodPage,
  type PublicDiet,
  type PublicFoodSummary,
  type FoodPatchInput,
  type FoodView,
  type MeasurementSaveInput,
  type MeasurementView,
  type NutritionExportView,
  type ProfileInput,
  type ProfileView,
  type ProvenanceView,
  type SettingsPatchInput,
  type SettingsView,
  type TargetView,
  diaryCopyResultSchema,
  foodShelfSchema,
  mealPhotoAccessSchema,
  mealProposalSchema,
  nutritionDaySchema,
  shelfFoodSchema,
  type DiaryCopyInput,
  type MealPhotoAccessView,
  type MealProposalView,
  type DiaryCopyResult,
  type DiaryEditInput,
  type AvoidedInput,
  type FavoriteInput,
  type FoodMeasure,
  type MeasureInput,
  type FoodShelfView,
  type MealLogInput,
  type EvolutionView,
  type NutritionDayView,
  type TimelineNoteInput,
  evolutionSchema,
  type OwnFoodInput,
  type MealTies, type SavedMealInput,
  type ShelfFood,
  type WaterInput,
} from './nutrition';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const failureSchema = z.object({
  code: z.string(),
  fields: z.array(z.string()).default([]),
});

/** The only way a frontend reaches the API: typed calls validated against the contracts. */
export default class ApiClient {
  readonly #baseUrl: string;

  readonly #fetch: FetchLike;

  #csrfToken = '';

  #operatorCsrf = '';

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

  async confirmEmailChange(token: string): Promise<void> {
    confirmEmailChangeResponseSchema.parse(
      await this.#post(appAuthPaths.confirmEmailChange, { token }),
    );
  }

  async changeEmail(
    token: string,
    input: { email: string; password?: string; idToken?: string },
  ): Promise<void> {
    changeEmailResponseSchema.parse(
      await this.#post(appAuthPaths.changeEmail, input, ApiClient.#bearer(token)),
    );
  }

  async signIn(input: SignInRequest): Promise<SessionResponse> {
    const body = await this.#post(appAuthPaths.signIn, input);
    return this.#remember(sessionResponseSchema.parse(body));
  }

  /** Google ID-token sign-in (001/FR-001, AC-001.2, decision 0038). */
  async signInWithGoogle(input: GoogleSignInRequest): Promise<SessionResponse> {
    const body = await this.#post(appAuthPaths.google, input);
    return this.#remember(sessionResponseSchema.parse(body));
  }

  /** Asks for a recovery link; the answer is the same for unknown addresses. */
  async forgotPassword(input: ForgotPasswordRequest): Promise<void> {
    forgotPasswordResponseSchema.parse(await this.#post(appAuthPaths.forgotPassword, input));
  }

  /** Sets the new password of a recovery link; old sessions end on the server (002/FR-030). */
  async resetPassword(input: ResetPasswordRequest): Promise<void> {
    resetPasswordResponseSchema.parse(await this.#post(appAuthPaths.resetPassword, input));
  }

  /**
   * Changes the password of the signed-in session (002/FR-029, FR-030); the renewal cookie
   * names the session that survives, the CSRF marker guards the cookie, and every other
   * session ends server-side.
   */
  async changePassword(input: ChangePasswordRequest): Promise<void> {
    changePasswordResponseSchema.parse(
      await this.#post(appAuthPaths.changePassword, input, this.#csrfMarker()),
    );
  }

  /** Lists the signed-in account's active sessions (018/FR-001). */
  async listSessions(accessToken: string): Promise<AccountSession[]> {
    return accountSessionListSchema.parse(
      await this.#get(appAuthPaths.sessions, accessToken),
    ).sessions;
  }

  /** Ends one session after FR-029 re-authentication (018/FR-003). */
  async endSession(
    accessToken: string,
    id: string,
    proof: { password?: string; idToken?: string },
  ): Promise<void> {
    const path = appAuthPaths.endSession.replace(':id', id);
    await this.#post(path, proof, {
      ...ApiClient.#bearer(accessToken),
      ...this.#csrfMarker(),
    });
  }

  /** Ends every session, including the current one (018/AC-003.1). */
  async endAllSessions(
    accessToken: string,
    proof: { password?: string; idToken?: string },
  ): Promise<void> {
    await this.#post(appAuthPaths.endAllSessions, proof, {
      ...ApiClient.#bearer(accessToken),
      ...this.#csrfMarker(),
    });
    this.#csrfToken = '';
  }

  /** Renews the session from the HttpOnly cookie; the browser sends it, scripts never see it. */
  async renew(): Promise<SessionResponse> {
    return this.#remember(sessionResponseSchema.parse(
      await this.#post(appAuthPaths.renew, {}, this.#csrfMarker()),
    ));
  }

  /** Reads the session without rotating the renewal credential (005/FR-033). None is a failure. */
  async session(): Promise<SessionProbe> {
    const probe = sessionProbeSchema.parse(await this.#get(appAuthPaths.session));
    if (probe.email === null) {
      throw new ApiFailure(401, 'unauthorized', []);
    }
    this.#csrfToken = probe.csrfToken;
    return probe;
  }

  async signOut(): Promise<void> {
    await this.#post(appAuthPaths.signOut, {}, this.#csrfMarker());
    this.#csrfToken = '';
  }

  async me(accessToken: string): Promise<MeResponse> {
    return meResponseSchema.parse(await this.#call(appAuthPaths.me, {
      headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
    }));
  }

  /** Reads the signed-in account language (032/FR-002). */
  async language(accessToken: string): Promise<LanguageResponse> {
    return languageResponseSchema.parse(await this.#get(appAuthPaths.language, accessToken));
  }

  /** Stores the signed-in account language (032/FR-002). */
  async saveLanguage(accessToken: string, input: LanguageRequest): Promise<LanguageResponse> {
    const body = await this.#post(appAuthPaths.language, input, ApiClient.#bearer(accessToken), 'PUT');
    return languageResponseSchema.parse(body);
  }

  async adminSignIn(input: AdminSignInRequest): Promise<AdminSignInResponse> {
    const answer = adminSignInResponseSchema.parse(await this.#post(adminAuthPaths.signIn, input));
    if (answer.status === 'signed_in') this.#rememberOperator(answer);
    return answer;
  }

  async adminEnroll(ticket: string, code: string): Promise<AdminSession> {
    return this.#rememberOperator(adminSessionSchema.parse(
      await this.#post(adminAuthPaths.enroll, { ticket, code }),
    ));
  }

  async adminRemoveFactor(token: string, input: AdminRemoveFactorRequest): Promise<void> {
    const body = await this.#post(adminAuthPaths.removeFactor, input, ApiClient.#bearer(token));
    adminRemoveFactorResponseSchema.parse(body);
  }

  async adminMe(token: string): Promise<AdminMeResponse> {
    return adminMeResponseSchema.parse(await this.#call(adminAuthPaths.me, {
      headers: { accept: 'application/json', authorization: `Bearer ${token}` },
    }));
  }

  async adminSignOut(token?: string): Promise<void> {
    await this.#post(adminAuthPaths.signOut, {}, {
      ...this.#operatorCsrfMarker(),
      ...(token ? ApiClient.#bearer(token) : {}),
    });
    this.#operatorCsrf = '';
  }

  /** Restores the operator session from the HttpOnly renewal cookie (003/FR-033). */
  async adminRenew(): Promise<AdminSession> {
    return this.#rememberOperator(adminSessionSchema.parse(
      await this.#post(adminAuthPaths.renew, {}, this.#operatorCsrfMarker()),
    ));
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

  async adminProductProvenance(token: string, id: string) {
    const path = catalogPath(catalogPaths.adminProductProvenance, { id });
    return productProvenanceSchema.parse(await this.#get(path, token));
  }

  async adminConfirmProductField(
    token: string,
    id: string,
    input: { field: string; valueId: string; revision: number },
  ) {
    const path = catalogPath(catalogPaths.adminProductProvenanceConfirm, { id });
    return productProvenanceSchema.parse(
      await this.#post(path, input, ApiClient.#bearer(token)),
    );
  }

  async adminImportRuns(token: string) {
    return importRunListSchema.parse(await this.#get(catalogPaths.adminImportRuns, token)).runs;
  }

  async adminProvenanceIssues(token: string) {
    return provenanceIssueListSchema.parse(
      await this.#get(catalogPaths.adminProvenanceIssues, token),
    ).issues;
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

  /** Publishes; the answer carries the site refresh state (002/FR-024). */
  async adminPublish(token: string, id: string): Promise<PublishedProduct> {
    const path = catalogPath(catalogPaths.adminPublish, { id });
    return publishedProductSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async adminArchive(token: string, id: string): Promise<PublishedProduct> {
    const path = catalogPath(catalogPaths.adminArchive, { id });
    return publishedProductSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  /** The version history of a product (003/FR-009), newest first. */
  async adminProductHistory(token: string, id: string): Promise<ProductPublication[]> {
    const path = catalogPath(catalogPaths.adminHistory, { id });
    return productPublicationListSchema.parse(await this.#get(path, token)).publications;
  }

  /**
   * Copies a version into the working copy as a draft (AC-009.1); the product leaves the
   * public catalog at once, and the answer carries the site refresh state (002/FR-024).
   */
  async adminRestoreProduct(token: string, id: string, version: number): Promise<PublishedProduct> {
    const path = catalogPath(catalogPaths.adminRestore, { id });
    const body = await this.#post(path, { version }, ApiClient.#bearer(token));
    return publishedProductSchema.parse(body);
  }

  /** Group products waiting for the catalog editor's review (decision 0019 item 17). */
  async adminGroupProducts(token: string): Promise<Product[]> {
    const body = await this.#get(catalogPaths.adminGroupProducts, token);
    return productListSchema.parse(body).products;
  }

  /** Records the review of a group product: make it public or keep it private (0019 item 17). */
  async reviewGroupProduct(
    token: string,
    id: string,
    visibility: 'public' | 'group',
  ): Promise<Product> {
    const path = catalogPath(catalogPaths.adminReviewGroupProduct, { id });
    const body = await this.#post(path, { visibility }, ApiClient.#bearer(token));
    return productSchema.parse(body);
  }

  /**
   * The household catalog (001/FR-006): the published public catalog plus the group's own
   * compounded products, with their composition.
   */
  async appProducts(token: string): Promise<Product[]> {
    const body = await this.#get(catalogPaths.appProducts, token);
    return productListSchema.parse(body).products;
  }

  /** Creates a compounded product; only the group sees it until a review (0019 item 17). */
  async createCompoundedProduct(token: string, input: CompoundedProductInput): Promise<Product> {
    const body = await this.#post(catalogPaths.appProducts, input, ApiClient.#bearer(token));
    return productSchema.parse(body);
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

  /**
   * Account search for support (003/FR-011): e-mail or identifier, health data never in the
   * answer. An empty query lists the newest accounts.
   */
  async adminAccounts(token: string, query = ''): Promise<AdminAccountSearch> {
    const trimmed = query.trim();
    const path = trimmed === ''
      ? backofficePaths.adminAccounts
      : `${backofficePaths.adminAccounts}?q=${encodeURIComponent(trimmed)}`;
    return adminAccountSearchSchema.parse(await this.#get(path, token));
  }

  /** Support resends the confirmation link of an unconfirmed account (003/FR-014). */
  async adminResendConfirmation(token: string, accountId: string): Promise<SupportMail> {
    const path = catalogPath(backofficePaths.adminResendConfirmation, { id: accountId });
    return supportMailSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  /** Support sends a password-recovery link; support never sees or sets a password (FR-014). */
  async adminSendRecovery(token: string, accountId: string): Promise<SupportMail> {
    const path = catalogPath(backofficePaths.adminSendRecovery, { id: accountId });
    return supportMailSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  /** The members of the account's group: names and which one holds an account (FR-013; XNU-153). */
  async adminGroupMembers(token: string, accountId: string): Promise<GroupMember[]> {
    const path = catalogPath(backofficePaths.adminAccountMembers, { id: accountId });
    return groupMemberListSchema.parse(await this.#get(path, token)).members;
  }

  /** The account's sealed health items, masked, and the caller's open reveals (FR-012). */
  async adminAccountReveals(token: string, accountId: string): Promise<RevealsListingView> {
    const path = catalogPath(backofficePaths.adminAccountReveals, { id: accountId });
    return revealsListingSchema.parse(await this.#get(path, token));
  }

  /** Opens one sealed item for the configured minutes after a justification (FR-012). */
  async adminReveal(
    token: string,
    accountId: string,
    input: { kind: RevealKind; itemId: string; justification: string },
  ): Promise<RevealOpened> {
    const path = catalogPath(backofficePaths.adminAccountReveals, { id: accountId });
    return revealOpenedSchema.parse(await this.#post(path, input, ApiClient.#bearer(token)));
  }

  /** The content of an open reveal; 410 reveal_expired once it is masked again (AC-012.1). */
  async adminRevealContent(token: string, revealId: string): Promise<RevealedContent> {
    const path = catalogPath(backofficePaths.adminReveal, { id: revealId });
    return revealedContentSchema.parse(await this.#get(path, token));
  }

  /** The super admin sets the reveal duration, 5 to 60 minutes (decision 0019 item 10). */
  async adminSetRevealMinutes(token: string, minutes: number): Promise<number> {
    const body = await this.#post(
      backofficePaths.adminRevealMinutes,
      { minutes },
      ApiClient.#bearer(token),
      'PUT',
    );
    return revealMinutesSchema.parse(body).minutes;
  }

  /** Deletion requests, newest first; open ones past 7 days come back expired (FR-013). */
  async adminDeletions(token: string): Promise<DeletionRequestView[]> {
    return deletionListSchema.parse(await this.#get(deletionPaths.adminDeletions, token)).requests;
  }

  /** Support records an account or member deletion; the account gets a confirm link. */
  async adminRequestDeletion(
    token: string,
    accountId: string,
    reason: string,
    memberId?: string,
  ): Promise<{ request: DeletionRequestView; mailSent: boolean }> {
    const body = await this.#post(
      deletionPaths.adminDeletions,
      memberId === undefined ? { accountId, reason } : { accountId, memberId, reason },
      ApiClient.#bearer(token),
    );
    return deletionCreatedSchema.parse(body);
  }

  async adminCancelDeletion(token: string, id: string): Promise<DeletionRequestView> {
    const path = catalogPath(deletionPaths.adminDeletionCancel, { id });
    return deletionRequestSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  /** Completes a confirmed request; the typed e-mail must match the account (FR-022). */
  async adminCompleteDeletion(
    token: string,
    id: string,
    confirmEmail: string,
  ): Promise<DeletionRequestView> {
    const path = catalogPath(deletionPaths.adminDeletionComplete, { id });
    const body = await this.#post(path, { confirmEmail }, ApiClient.#bearer(token));
    return deletionRequestSchema.parse(body);
  }

  async createAttendance(token: string, patientAccountId: string): Promise<AttendanceView> {
    const body = await this.#post(
      attendancePaths.create,
      { patientAccountId },
      ApiClient.#bearer(token),
    );
    return attendanceViewSchema.parse(body);
  }

  async readAttendance(token: string, id: string): Promise<AttendanceView> {
    const body = await this.#get(catalogPath(attendancePaths.one, { id }), token);
    return attendanceViewSchema.parse(body);
  }

  async consentAttendance(token: string, id: string): Promise<AttendanceView> {
    const path = catalogPath(attendancePaths.consent, { id });
    const body = await this.#post(path, {}, ApiClient.#bearer(token));
    return attendanceViewSchema.parse(body);
  }

  async sendAttendanceSignal(
    token: string,
    id: string,
    kind: 'offer' | 'answer' | 'ice',
    payload: string,
  ): Promise<void> {
    await this.#post(
      catalogPath(attendancePaths.signals, { id }),
      { kind, payload },
      ApiClient.#bearer(token),
    );
  }

  async attendanceSignals(token: string, id: string): Promise<{
    id: string; senderAccountId: string; kind: 'offer' | 'answer' | 'ice'; payload: string;
  }[]> {
    const body = await this.#get(
      catalogPath(attendancePaths.signals, { id }),
      token,
    ) as { signals: {
      id: string; senderAccountId: string; kind: 'offer' | 'answer' | 'ice'; payload: string;
    }[] };
    return body.signals;
  }

  async saveAttendanceRecording(token: string, id: string, recording: string): Promise<void> {
    await this.#post(
      catalogPath(attendancePaths.recording, { id }),
      { recording },
      ApiClient.#bearer(token),
    );
  }

  async releaseAttendanceRecord(token: string, id: string): Promise<AttendanceView> {
    const path = catalogPath(attendancePaths.release, { id });
    const body = await this.#post(path, {}, ApiClient.#bearer(token));
    return attendanceViewSchema.parse(body);
  }

  async deleteAttendanceRecording(token: string, id: string): Promise<AttendanceView> {
    const path = catalogPath(attendancePaths.recording, { id });
    const body = await this.#call(path, {
      method: 'DELETE',
      headers: { accept: 'application/json', ...ApiClient.#bearer(token) },
    });
    return attendanceViewSchema.parse(body);
  }

  async listAttendances(token: string): Promise<AttendanceView[]> {
    const body = await this.#get(attendancePaths.list, token);
    return attendanceListSchema.parse(body).attendances;
  }

  async createProfessionalAttendance(token: string, grantId: string): Promise<AttendanceView> {
    const body = await this.#post(
      attendancePaths.professionalCreate,
      { grantId },
      ApiClient.#bearer(token),
    );
    return attendanceViewSchema.parse(body);
  }

  async readProfessionalAttendance(token: string, id: string): Promise<AttendanceView> {
    const body = await this.#get(catalogPath(attendancePaths.professionalOne, { id }), token);
    return attendanceViewSchema.parse(body);
  }

  async consentProfessionalAttendance(token: string, id: string): Promise<AttendanceView> {
    const path = catalogPath(attendancePaths.professionalConsent, { id });
    const body = await this.#post(path, {}, ApiClient.#bearer(token));
    return attendanceViewSchema.parse(body);
  }

  async sendProfessionalAttendanceSignal(
    token: string,
    id: string,
    kind: 'offer' | 'answer' | 'ice',
    payload: string,
  ): Promise<void> {
    await this.#post(
      catalogPath(attendancePaths.professionalSignals, { id }),
      { kind, payload },
      ApiClient.#bearer(token),
    );
  }

  async professionalAttendanceSignals(token: string, id: string): Promise<{
    id: string; senderAccountId: string; kind: 'offer' | 'answer' | 'ice'; payload: string;
  }[]> {
    const body = await this.#get(
      catalogPath(attendancePaths.professionalSignals, { id }),
      token,
    ) as { signals: {
      id: string; senderAccountId: string; kind: 'offer' | 'answer' | 'ice'; payload: string;
    }[] };
    return body.signals;
  }

  async saveProfessionalAttendanceRecording(
    token: string,
    id: string,
    recording: string,
  ): Promise<void> {
    await this.#post(
      catalogPath(attendancePaths.professionalRecording, { id }),
      { recording },
      ApiClient.#bearer(token),
    );
  }

  async readProfessionalAttendanceRecord(
    token: string,
    id: string,
  ): Promise<{ released: true }> {
    const body = await this.#get(
      catalogPath(attendancePaths.professionalRecord, { id }),
      token,
    ) as { released: true };
    return body;
  }

  async createOperatorAttendance(
    token: string,
    patientAccountId: string,
    purpose: 'kyc' | 'test',
  ): Promise<AttendanceView> {
    const body = await this.#post(
      attendancePaths.operatorCreate,
      { patientAccountId, purpose },
      ApiClient.#bearer(token),
    );
    return attendanceViewSchema.parse(body);
  }

  async readOperatorAttendance(token: string, id: string): Promise<AttendanceView> {
    const body = await this.#get(catalogPath(attendancePaths.operatorOne, { id }), token);
    return attendanceViewSchema.parse(body);
  }

  async consentOperatorAttendance(token: string, id: string): Promise<AttendanceView> {
    const path = catalogPath(attendancePaths.operatorConsent, { id });
    const body = await this.#post(path, {}, ApiClient.#bearer(token));
    return attendanceViewSchema.parse(body);
  }

  async sendOperatorAttendanceSignal(
    token: string,
    id: string,
    kind: 'offer' | 'answer' | 'ice',
    payload: string,
  ): Promise<void> {
    await this.#post(
      catalogPath(attendancePaths.operatorSignals, { id }),
      { kind, payload },
      ApiClient.#bearer(token),
    );
  }

  async operatorAttendanceSignals(token: string, id: string): Promise<{
    id: string; senderAccountId: string; kind: 'offer' | 'answer' | 'ice'; payload: string;
  }[]> {
    const body = await this.#get(
      catalogPath(attendancePaths.operatorSignals, { id }),
      token,
    ) as { signals: {
      id: string; senderAccountId: string; kind: 'offer' | 'answer' | 'ice'; payload: string;
    }[] };
    return body.signals;
  }

  async saveOperatorAttendanceRecording(
    token: string,
    id: string,
    recording: string,
  ): Promise<void> {
    await this.#post(
      catalogPath(attendancePaths.operatorRecording, { id }),
      { recording },
      ApiClient.#bearer(token),
    );
  }

  /** The signed-in customer sends feedback (003/FR-015). */
  async sendFeedback(token: string, input: FeedbackInputValue): Promise<{ id: string }> {
    const body = await this.#post(feedbackPaths.appFeedback, input, ApiClient.#bearer(token));
    return feedbackSentSchema.parse(body);
  }

  /** Support lists feedback, newest first, optionally by state. */
  async adminFeedback(
    token: string,
    state: FeedbackStateValue | null,
  ): Promise<FeedbackEntryView[]> {
    const path = state ? `${feedbackPaths.adminFeedback}?state=${state}` : feedbackPaths.adminFeedback;
    return feedbackListSchema.parse(await this.#get(path, token)).entries;
  }

  async adminSetFeedbackState(
    token: string,
    id: string,
    state: FeedbackStateValue,
  ): Promise<FeedbackEntryView> {
    const path = catalogPath(feedbackPaths.adminFeedbackState, { id });
    return feedbackEntrySchema.parse(await this.#post(path, { state }, ApiClient.#bearer(token)));
  }

  async adminAddFeedbackNote(token: string, id: string, body: string): Promise<FeedbackEntryView> {
    const path = catalogPath(feedbackPaths.adminFeedbackNotes, { id });
    return feedbackEntrySchema.parse(await this.#post(path, { body }, ApiClient.#bearer(token)));
  }

  /** Product or guide categories with how many items use each (003/FR-027). */
  async adminContentCategories(
    token: string,
    kind: CategoryKindValue,
  ): Promise<ContentCategoryView[]> {
    const path = catalogPath(contentPaths.adminCategories, { kind });
    return contentCategoryListSchema.parse(await this.#get(path, token)).categories;
  }

  async adminSaveContentCategory(
    token: string,
    kind: CategoryKindValue,
    id: string | null,
    input: ContentCategoryInput,
  ): Promise<ContentCategoryView> {
    const path = id === null
      ? catalogPath(contentPaths.adminCategories, { kind })
      : catalogPath(contentPaths.adminCategory, { kind, id });
    const body = await this.#post(path, input, ApiClient.#bearer(token), id === null ? 'POST' : 'PUT');
    return contentCategorySchema.parse(body);
  }

  /** Deletes an unused category; the API answers 409 category_in_use otherwise. */
  async adminDeleteContentCategory(
    token: string,
    kind: CategoryKindValue,
    id: string,
  ): Promise<void> {
    const path = catalogPath(contentPaths.adminCategory, { kind, id });
    await this.#post(path, undefined, ApiClient.#bearer(token), 'DELETE');
  }

  /** Glossary terms, guide articles, or news with their state and version (003/FR-025). */
  async adminEditorial(token: string, kind: EditorialKindValue): Promise<EditorialEntryView[]> {
    const path = catalogPath(contentPaths.adminEntries, { kind });
    return editorialListSchema.parse(await this.#get(path, token)).entries;
  }

  /** Creates (id null) or saves the working copy; the public does not change. */
  async adminSaveEditorial(
    token: string,
    kind: EditorialKindValue,
    id: string | null,
    draft: { slug: string; fields: EditorialFieldValues },
  ): Promise<EditorialEntryView> {
    const path = id === null
      ? catalogPath(contentPaths.adminEntries, { kind })
      : catalogPath(contentPaths.adminEntry, { kind, id });
    const body = await this.#post(path, draft, ApiClient.#bearer(token), id === null ? 'POST' : 'PUT');
    return editorialEntrySchema.parse(body);
  }

  /** Publishes, withdraws, or restores a version into the working copy (FR-009). The write
   * actions carry the site refresh state (002/FR-024); restore does not touch the site. */
  async adminEditorialAction(
    token: string,
    kind: EditorialKindValue,
    id: string,
    action: 'publish' | 'withdraw' | { restore: number },
  ): Promise<EditorialWriteView> {
    const paths = {
      publish: contentPaths.adminEntryPublish,
      withdraw: contentPaths.adminEntryWithdraw,
    };
    const restoring = typeof action === 'object';
    const template = restoring ? contentPaths.adminEntryRestore : paths[action];
    const path = catalogPath(template, { kind, id });
    const body = await this.#post(
      path,
      restoring ? { version: action.restore } : {},
      ApiClient.#bearer(token),
    );
    return editorialWriteSchema.parse(body);
  }

  async adminEditorialHistory(
    token: string,
    kind: EditorialKindValue,
    id: string,
  ): Promise<PublicationView[]> {
    const path = catalogPath(contentPaths.adminEntryHistory, { kind, id });
    return publicationListSchema.parse(await this.#get(path, token)).publications;
  }

  /** What the public sees: the latest visible publication of each published entry. */
  async publicEditorial(kind: EditorialKindValue): Promise<PublicEntryView[]> {
    const path = catalogPath(contentPaths.publicEntries, { kind });
    return publicEntryListSchema.parse(await this.#get(path)).entries;
  }

  /** Scheduled jobs with their recent runs (003/FR-019). */
  async adminJobs(token: string): Promise<JobStatusView[]> {
    return jobListSchema.parse(await this.#get(operationsPaths.adminJobs, token)).jobs;
  }

  /** Runs a job now; the new run comes back with its result (AC-019.1). */
  async adminRerunJob(token: string, job: string): Promise<JobRerunView> {
    const path = catalogPath(operationsPaths.adminJobRerun, { job });
    return jobRerunSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  /** The site refresh queue read behind the backoffice pending state (003/FR-029). */
  async adminSiteRefresh(token: string): Promise<SiteRefreshStatusView> {
    return siteRefreshStatusSchema.parse(await this.#get(operationsPaths.adminSiteRefresh, token));
  }

  /** The generated pages of the site (039/FR-003). */
  async adminSitePages(token: string): Promise<SitePagesView> {
    return sitePagesSchema.parse(await this.#get(operationsPaths.adminSitePages, token));
  }

  /** Makes pages again, or clears the cache of the public reads. */
  async adminSitePagesAct(token: string, action: SitePagesAction): Promise<void> {
    await this.#post(operationsPaths.adminSitePages, action, ApiClient.#bearer(token));
  }

  /** The exchange rate in use and the last 48 hours (003/FR-020). */
  async adminRates(token: string): Promise<ExchangeRatesView> {
    return exchangeRatesSchema.parse(await this.#get(operationsPaths.adminRates, token));
  }

  /** Records a manual rate with a reason for the current hour. */
  async adminSetManualRate(token: string, input: ManualRateInput): Promise<ExchangeRatesView> {
    const body = await this.#post(operationsPaths.adminRates, input, ApiClient.#bearer(token));
    return exchangeRatesSchema.parse(body);
  }

  /** Affiliates with clicks, commissions, and balance (003/FR-016). */
  async adminAffiliates(token: string): Promise<AffiliateListView> {
    return affiliateListSchema.parse(await this.#get(affiliatePaths.adminAffiliates, token));
  }

  /** Sets the commission per sign-up; 0 turns sign-up commissions off (002/FR-020). */
  async adminSetCommission(token: string, commissionCents: number): Promise<AffiliateListView> {
    const body = await this.#post(
      affiliatePaths.adminCommissionSetting,
      { commissionCents },
      ApiClient.#bearer(token),
      'PUT',
    );
    return affiliateListSchema.parse(body);
  }

  /** The account's affiliate, or null before activation (001/FR-037). */
  async myAffiliate(token: string): Promise<OwnAffiliateView> {
    return ownAffiliateSchema.parse(await this.#get(affiliatePaths.appAffiliate, token)).affiliate;
  }

  async activateAffiliate(token: string, code: string): Promise<OwnAffiliateView> {
    const body = await this.#post(affiliatePaths.appAffiliate, { code }, ApiClient.#bearer(token));
    return ownAffiliateSchema.parse(body).affiliate;
  }

  async requestPayout(token: string, amountCents: number): Promise<OwnAffiliateView> {
    const body = await this.#post(
      affiliatePaths.appPayouts,
      { amountCents },
      ApiClient.#bearer(token),
    );
    return ownAffiliateSchema.parse(body).affiliate;
  }

  /** Records a click on an affiliate link; the answer never says whether the code exists. */
  async recordAffiliateClick(code: string): Promise<void> {
    await this.#post(catalogPath(affiliatePaths.publicClick, { code }), {});
  }

  async adminAffiliate(token: string, id: string): Promise<AffiliateDetailView> {
    const path = catalogPath(affiliatePaths.adminAffiliate, { id });
    return affiliateDetailSchema.parse(await this.#get(path, token));
  }

  /** Decides a commission (003/FR-017); returns the affiliate as it stands after. */
  async adminDecideCommission(
    token: string,
    id: string,
    item: string,
    decision: CommissionDecisionInput,
  ): Promise<AffiliateDetailView> {
    const path = catalogPath(affiliatePaths.adminCommission, { id, item });
    return affiliateDetailSchema.parse(await this.#post(path, decision, ApiClient.#bearer(token)));
  }

  /** Decides a payout; a rejection needs a reason, a payment a date and a reference. */
  async adminDecidePayout(
    token: string,
    id: string,
    item: string,
    decision: PayoutDecisionInput,
  ): Promise<AffiliateDetailView> {
    const path = catalogPath(affiliatePaths.adminPayout, { id, item });
    return affiliateDetailSchema.parse(await this.#post(path, decision, ApiClient.#bearer(token)));
  }

  /** Every terms and privacy version, newest first (super admin, 003/FR-024). */
  async adminLegal(token: string): Promise<LegalDocumentView[]> {
    const body = await this.#get(legalPaths.adminDocuments, token);
    return legalDocumentListSchema.parse(body).documents;
  }

  /** Publishes the next version; the answer carries the site refresh (002/FR-024). */
  async adminPublishLegal(
    token: string,
    kind: LegalKindValue,
    input: LegalPublishInput,
  ): Promise<{ documents: LegalDocumentView[]; siteRefresh: SiteRefreshStateView }> {
    const path = catalogPath(legalPaths.adminPublish, { kind });
    const body = await this.#post(path, input, ApiClient.#bearer(token));
    return legalPublishSchema.parse(body);
  }

  /** The current terms and privacy texts (no session). */
  async publicLegal(): Promise<LegalDocumentView[]> {
    return legalDocumentListSchema.parse(await this.#get(legalPaths.publicDocuments)).documents;
  }

  /** The current versions the signed-in account still has to accept. */
  async legalPending(token: string): Promise<LegalDocumentView[]> {
    return legalDocumentListSchema.parse(await this.#get(legalPaths.appPending, token)).documents;
  }

  /** Accepts one version; returns what is still pending. */
  async acceptLegal(
    token: string,
    kind: LegalKindValue,
    version: number,
  ): Promise<LegalDocumentView[]> {
    const input = { kind, version };
    const body = await this.#post(legalPaths.appAccept, input, ApiClient.#bearer(token));
    return legalDocumentListSchema.parse(body).documents;
  }

  /** Suggested comparison pairs of a product category (003/FR-028). */
  async adminPairs(token: string, category: string): Promise<ComparisonPairView[]> {
    const path = catalogPath(pairPaths.adminPairs, { category });
    return pairListSchema.parse(await this.#get(path, token)).pairs;
  }

  /** Adds a pair; a seventh answers 409 pair_limit. Returns the category's pairs. */
  async adminAddPair(
    token: string,
    category: string,
    products: [string, string],
  ): Promise<ComparisonPairView[]> {
    const path = catalogPath(pairPaths.adminPairs, { category });
    const body = await this.#post(path, { products }, ApiClient.#bearer(token));
    return pairListSchema.parse(body).pairs;
  }

  async adminRemovePair(
    token: string,
    category: string,
    id: string,
  ): Promise<ComparisonPairView[]> {
    const path = catalogPath(pairPaths.adminPair, { category, id });
    const body = await this.#post(path, undefined, ApiClient.#bearer(token), 'DELETE');
    return pairListSchema.parse(body).pairs;
  }

  /** The pairs the site suggests for a category (005/FR-008). */
  async publicPairs(slug: string): Promise<ComparisonPairView[]> {
    const path = catalogPath(pairPaths.publicPairs, { slug });
    return pairListSchema.parse(await this.#get(path)).pairs;
  }

  /** The account confirms the deletion with the mailed link (no session). */
  async confirmDeletion(token: string): Promise<void> {
    await this.#post(deletionPaths.appDeletionConfirm, { token });
  }

  /** What the mailed token opens: the account e-mail or the member name (no session). */
  async previewDeletion(token: string): Promise<DeletionPreview> {
    return deletionPreviewSchema.parse(
      await this.#post(deletionPaths.appDeletionPreview, { token }),
    );
  }

  /** Every operator for the super admin (003/FR-004); never a password or a secret. */
  async adminOperators(token: string): Promise<AdminOperator[]> {
    const body = await this.#get(operatorPaths.adminOperators, token);
    return adminOperatorListSchema.parse(body).operators;
  }

  /** Invites an operator by e-mail; `mailSent` is false when the mail failed and can be resent. */
  async adminInviteOperator(
    token: string,
    input: OperatorInviteInput,
  ): Promise<OperatorInviteResult> {
    const body = await this.#post(operatorPaths.adminOperators, input, ApiClient.#bearer(token));
    return operatorInviteResultSchema.parse(body);
  }

  async adminResendOperatorInvite(token: string, id: string): Promise<OperatorInviteResult> {
    const path = catalogPath(operatorPaths.adminOperatorInvite, { id });
    return operatorInviteResultSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async adminSetOperatorRoles(
    token: string,
    id: string,
    roles: OperatorRoleName[],
  ): Promise<AdminOperator> {
    const path = catalogPath(operatorPaths.adminOperatorRoles, { id });
    const body = await this.#post(path, { roles }, ApiClient.#bearer(token), 'PUT');
    return adminOperatorSchema.parse(body);
  }

  async adminSetOperatorActive(token: string, id: string, active: boolean): Promise<AdminOperator> {
    const path = catalogPath(operatorPaths.adminOperatorActive, { id });
    const body = await this.#post(path, { active }, ApiClient.#bearer(token), 'PUT');
    return adminOperatorSchema.parse(body);
  }

  /** The invited operator sets a password through the invite link (no session). */
  async acceptOperatorInvite(tokenValue: string, password: string): Promise<void> {
    await this.#post(operatorPaths.acceptInvite, { token: tokenValue, password });
  }

  /** The aggregate home dashboard (003/FR-021); no name, e-mail, or health data. */
  async adminDashboard(token: string): Promise<AdminDashboard> {
    return adminDashboardSchema.parse(await this.#get(backofficePaths.adminDashboard, token));
  }

  /** Aggregate diary use of catalog foods (009/FR-020). No account, grams, or meal. */
  async adminBiNutrition(token: string): Promise<NutritionBi> {
    return nutritionBiSchema.parse(await this.#get(backofficePaths.adminBiNutrition, token));
  }

  /** Aggregate stock and dose-state counts (009/FR-020). No house, dose value, or member. */
  async adminBiPharmacology(token: string): Promise<PharmacologyBi> {
    return pharmacologyBiSchema.parse(await this.#get(backofficePaths.adminBiPharmacology, token));
  }

  /** Aggregate session and set counts (009/FR-020). No member and no load. */
  async adminBiSports(token: string): Promise<SportsBi> {
    return sportsBiSchema.parse(await this.#get(backofficePaths.adminBiSports, token));
  }

  /** Products in household stock for harm control (009/FR-020). Steroid and SARM stay out. */
  async adminBiHarm(token: string): Promise<HarmBi> {
    return harmBiSchema.parse(await this.#get(backofficePaths.adminBiHarm, token));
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

  async publicStacks(): Promise<StackSummary[]> {
    return stackListSchema.parse(await this.#get(stackPaths.publicStacks)).stacks;
  }

  async publicHarmControl(): Promise<HarmControlContext[]> {
    return harmControlContextListSchema.parse(
      await this.#get(harmControlPaths.publicContexts),
    ).contexts;
  }

  async publicCollaterals(): Promise<CollateralKnowledge> {
    return collateralKnowledgeSchema.parse(await this.#get(harmControlPaths.publicCollaterals));
  }

  async publicProductFacts(slug: string): Promise<ProductFact[]> {
    const path = catalogPath(harmControlPaths.productFacts, { slug });
    return productFactListSchema.parse(await this.#get(path)).facts;
  }

  async adminMarkStackControl(
    token: string,
    slug: string,
    controlStack: boolean,
  ): Promise<{ controlStack: boolean }> {
    const path = catalogPath(stackPaths.adminControl, { slug });
    return stackControlSchema.parse(
      await this.#post(path, { controlStack }, ApiClient.#bearer(token), 'PUT'),
    );
  }

  /** The recipes under review, with how many are in each state (037/FR-003). */
  async adminRecipes(
    token: string,
    filter: RecipeReviewFilterInput = {},
  ): Promise<RecipeReviewListView> {
    const query = new URLSearchParams();
    Object.entries(filter).forEach(([name, value]) => {
      if (value) query.set(name, value);
    });
    return recipeReviewListSchema.parse(
      await this.#get(`${recipeReviewPaths.list}?${query.toString()}`, token),
    );
  }

  async adminRecipe(token: string, id: string): Promise<RecipeReviewDetailView> {
    return recipeReviewDetailSchema.parse(
      await this.#get(catalogPath(recipeReviewPaths.one, { id }), token),
    );
  }

  /** The menu days and the diets that a refusal reaches (037/FR-010). */
  async adminRecipeImpact(token: string, id: string): Promise<RecipeImpactView> {
    return recipeImpactSchema.parse(
      await this.#get(catalogPath(recipeReviewPaths.impact, { id }), token),
    );
  }

  async adminDecideRecipe(
    token: string,
    id: string,
    input: RecipeDecisionBody,
  ): Promise<RecipeReviewSaved> {
    const path = catalogPath(recipeReviewPaths.decisions, { id });
    return recipeReviewSavedSchema.parse(
      await this.#post(path, input, ApiClient.#bearer(token)),
    );
  }

  async adminUndoRecipe(token: string, id: string, revision: number): Promise<RecipeReviewSaved> {
    const path = catalogPath(recipeReviewPaths.undo, { id });
    return recipeReviewSavedSchema.parse(
      await this.#post(path, { revision }, ApiClient.#bearer(token)),
    );
  }

  /** Saves the preparation as a new version (037/FR-027). */
  async adminPrepareRecipe(
    token: string,
    id: string,
    input: RecipePreparationBody,
  ): Promise<RecipeReviewSaved> {
    const path = catalogPath(recipeReviewPaths.preparation, { id });
    return recipeReviewSavedSchema.parse(
      await this.#post(path, input, ApiClient.#bearer(token), 'PUT'),
    );
  }

  /** The foods that no step names, before anything is saved (037/FR-026). */
  async adminCheckPreparation(token: string, id: string, steps: string[]): Promise<string[]> {
    const path = catalogPath(recipeReviewPaths.preparationCheck, { id });
    return recipePreparationCheckSchema.parse(
      await this.#post(path, { steps }, ApiClient.#bearer(token)),
    ).unnamed;
  }

  async adminHarmControl(token: string): Promise<HarmControlContext[]> {
    return harmControlContextListSchema.parse(
      await this.#get(harmControlPaths.adminContexts, token),
    ).contexts;
  }

  async adminAddHarmControl(
    token: string,
    input: Omit<HarmControlContext, 'id'>,
  ): Promise<HarmControlContext> {
    return harmControlContextSchema.parse(
      await this.#post(harmControlPaths.adminContexts, input, ApiClient.#bearer(token)),
    );
  }

  /** A published stack, or null when no published stack has this slug. */
  async publicStack(slug: string): Promise<Stack | null> {
    try {
      return stackSchema.parse(await this.#get(catalogPath(stackPaths.publicStack, { slug })));
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 404) {
        return null;
      }
      throw failure;
    }
  }

  async inventory(token: string, archived = false): Promise<InventoryItem[]> {
    const path = archived ? inventoryPaths.archive : inventoryPaths.items;
    return inventoryListSchema.parse(await this.#get(path, token)).items;
  }

  async addItem(token: string, input: NewItem): Promise<InventoryItem> {
    const body = await this.#post(inventoryPaths.items, input, ApiClient.#bearer(token));
    return inventoryItemSchema.parse(body);
  }

  /**
   * 001/FR-027: proposes item fields from a label photo, read behind the server-side reader
   * port (decision 0029). Nothing is saved — the proposal exists only in the answer
   * (001/NFR-004); confirming the form is the first write.
   */
  async proposeItem(token: string, input: NewItemProposal): Promise<ItemProposal> {
    const body = await this.#post(inventoryPaths.proposals, input, ApiClient.#bearer(token));
    return itemProposalSchema.parse(body);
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

  async editItem(token: string, id: string, input: ItemEdit): Promise<InventoryItem> {
    const path = catalogPath(inventoryPaths.item, { id });
    const body = await this.#post(path, input, ApiClient.#bearer(token), 'PATCH');
    return inventoryItemSchema.parse(body);
  }

  async discardItem(token: string, id: string): Promise<InventoryItem> {
    return this.#itemAction(token, inventoryPaths.discard, id, {});
  }

  async protocols(token: string): Promise<Protocol[]> {
    return protocolListSchema.parse(await this.#get(schedulePaths.protocols, token)).protocols;
  }

  async addProtocol(token: string, input: NewProtocol): Promise<Protocol> {
    const body = await this.#post(schedulePaths.protocols, input, ApiClient.#bearer(token));
    return protocolSchema.parse(body);
  }

  /**
   * 001/FR-026: proposes protocol fields from free text, parsed in our own process. Nothing
   * is saved — the proposal exists only in the answer (001/NFR-004); the confirmation is
   * the first write.
   */
  async proposeProtocol(token: string, text: string): Promise<Proposal> {
    const body = await this.#post(schedulePaths.proposals, { text }, ApiClient.#bearer(token));
    return z.object({ proposal: proposalSchema }).parse(body).proposal;
  }

  async editProtocol(token: string, id: string, input: EditProtocol): Promise<Protocol> {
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

  async deleteProtocol(token: string, id: string): Promise<void> {
    const path = catalogPath(schedulePaths.protocol, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async reuseProtocol(token: string, id: string): Promise<Protocol> {
    const path = catalogPath(schedulePaths.reuse, { id });
    return protocolSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  /** 001/FR-015 (AC-015.1): copies a protocol configuration to another member of the group. */
  async copyProtocol(token: string, id: string, memberId: string): Promise<Protocol> {
    const path = catalogPath(schedulePaths.copy, { id });
    const body = await this.#post(path, { memberId }, ApiClient.#bearer(token));
    return protocolSchema.parse(body);
  }

  async today(token: string): Promise<Today> {
    return todaySchema.parse(await this.#get(schedulePaths.today, token));
  }

  /** The Monday-through-Sunday week that contains `day` (001/FR-052). */
  async week(token: string, day: string): Promise<Week> {
    const query = new URLSearchParams({ day });
    return weekSchema.parse(await this.#get(`${schedulePaths.week}?${query}`, token));
  }

  /** Confirms, rejects, or undoes a dose. A confirmation may carry the site it used. */
  async decideDose(
    token: string,
    id: string,
    action: 'confirm' | 'reject' | 'undo',
    siteId?: string | null,
  ): Promise<Dose> {
    const path = catalogPath(schedulePaths[action], { id });
    const body = action === 'confirm' && siteId !== undefined && siteId !== null ? { siteId } : {};
    return doseSchema.parse(await this.#post(path, body, ApiClient.#bearer(token)));
  }

  /**
   * Confirms several pending doses of the same member at the same time as one shot (001/FR-039,
   * AC-039.1): one site, one note, one deduction per product.
   */
  async confirmCombined(
    token: string,
    doseIds: string[],
    siteId: string | null,
    note: string | null,
  ): Promise<Dose[]> {
    const input = confirmCombinedSchema.parse({
      doseIds,
      ...(siteId === null ? {} : { siteId }),
      ...(note === null ? {} : { note }),
    });
    const body = await this.#post(
      schedulePaths.combinedInjection,
      input,
      ApiClient.#bearer(token),
    ) as { doses: unknown[] };
    return body.doses.map((dose) => doseSchema.parse(dose));
  }

  /** The system's injection sites plus the member's own, in rotation order (001/FR-044). */
  async injectionSites(token: string): Promise<InjectionSite[]> {
    return injectionSiteListSchema.parse(
      await this.#get(injectionSitePaths.sites, token),
    ).sites;
  }

  /** Adds an injection site that belongs to the signed-in member (decision 0019 item 18). */
  async addInjectionSite(token: string, label: string): Promise<InjectionSite> {
    const input = addInjectionSiteSchema.parse({ label });
    return injectionSiteSchema.parse(
      await this.#post(injectionSitePaths.sites, input, ApiClient.#bearer(token)),
    );
  }

  /** The routine windows ruling the signed-in member (001/FR-038). */
  async windows(token: string): Promise<{ windows: RoutineWindow[]; own: boolean }> {
    return windowsListSchema.parse(await this.#get(schedulePaths.windows, token));
  }

  /** Replaces the member's own window set (AC-038.3); an empty set removes the override. */
  async saveWindows(token: string, windows: SaveWindows['windows']): Promise<RoutineWindow[]> {
    const body = await this.#post(schedulePaths.windows, { windows }, ApiClient.#bearer(token), 'PUT');
    return windowsListSchema.parse(body).windows;
  }

  /** Replaces the group's window set; owner only. */
  async saveGroupWindows(token: string, windows: SaveWindows['windows']): Promise<RoutineWindow[]> {
    const body = await this.#post(
      schedulePaths.groupWindows,
      { windows },
      ApiClient.#bearer(token),
      'PUT',
    );
    return windowsListSchema.parse(body).windows;
  }

  /** Confirms or rejects every pending dose of one window on the day (AC-038.1). */
  async decideWindow(
    token: string,
    id: string,
    action: 'confirm' | 'reject',
  ): Promise<{ decided: number; left: number }> {
    const key = action === 'confirm' ? 'windowConfirm' : 'windowReject';
    const path = catalogPath(schedulePaths[key], { id });
    return windowDecisionSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async groupSettings(token: string): Promise<GroupSettings> {
    return groupSettingsSchema.parse(await this.#get(groupPaths.settings, token));
  }

  async saveGroupSettings(token: string, input: GroupSettings): Promise<GroupSettings> {
    const body = await this.#post(groupPaths.settings, input, ApiClient.#bearer(token), 'PUT');
    return groupSettingsSchema.parse(body);
  }

  async requestGroupExport(
    token: string,
    proof: { password?: string; idToken?: string },
  ): Promise<{ token: string; expiresAt: string }> {
    return groupExportLinkSchema.parse(
      await this.#post(groupPaths.export, proof, ApiClient.#bearer(token)),
    );
  }

  async downloadGroupExport(token: string, exportToken: string) {
    const path = groupPaths.exportDownload.replace(':token', encodeURIComponent(exportToken));
    return groupExportPayloadSchema.parse(await this.#get(path, token));
  }

  /** The signed-in member's own profile (001/FR-002, decision 0012). */
  async profile(token: string): Promise<Profile> {
    return profileSchema.parse(await this.#get(profilePaths.profile, token));
  }

  async saveProfile(token: string, input: Profile): Promise<Profile> {
    const body = await this.#post(profilePaths.profile, input, ApiClient.#bearer(token), 'PUT');
    return profileSchema.parse(body);
  }

  async members(token: string): Promise<Member[]> {
    return memberListSchema.parse(await this.#get(memberPaths.members, token)).members;
  }

  async addMember(token: string, input: MemberInput): Promise<Member> {
    const body = await this.#post(memberPaths.members, input, ApiClient.#bearer(token));
    return memberSchema.parse(body);
  }

  async saveMember(token: string, id: string, input: MemberInput): Promise<Member> {
    const path = catalogPath(memberPaths.member, { id });
    return memberSchema.parse(await this.#post(path, input, ApiClient.#bearer(token), 'PUT'));
  }

  async inviteMember(token: string, id: string): Promise<Invitation> {
    const path = catalogPath(memberPaths.invitation, { id });
    return invitationSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async acceptInvitation(token: string, invitation: string): Promise<void> {
    await this.#post(memberPaths.accept, { token: invitation }, ApiClient.#bearer(token));
  }

  async assignMember(token: string, protocolId: string, memberId: string): Promise<Protocol> {
    const path = catalogPath(memberPaths.protocolMember, { id: protocolId });
    const body = await this.#post(path, { memberId }, ApiClient.#bearer(token), 'PUT');
    return protocolSchema.parse(body);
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

  async trainingPrograms(token: string): Promise<CatalogProgram[]> {
    const body = await this.#get(trainingPaths.memberPrograms, token);
    return catalogListSchema.parse(body).programs;
  }

  async startProgram(token: string, programId: string): Promise<Routine> {
    const path = trainingPath(trainingPaths.memberStartProgram, { id: programId });
    return routineSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async trainingRoutines(token: string): Promise<Routine[]> {
    const body = await this.#get(trainingPaths.memberRoutines, token);
    return routineListSchema.parse(body).routines;
  }

  async createRoutine(token: string, input: RoutineInput): Promise<Routine> {
    const body = await this.#post(trainingPaths.memberRoutines, input, ApiClient.#bearer(token));
    return routineSchema.parse(body);
  }

  async trainingRoutine(token: string, id: string): Promise<Routine> {
    const path = trainingPath(trainingPaths.memberRoutine, { id });
    return routineSchema.parse(await this.#get(path, token));
  }

  async updateRoutine(token: string, id: string, input: RoutineInput): Promise<Routine> {
    const path = trainingPath(trainingPaths.memberRoutine, { id });
    const body = await this.#post(path, input, ApiClient.#bearer(token), 'PUT');
    return routineSchema.parse(body);
  }

  // Personal trainer (spec 016).

  async trainerCatalog(token: string): Promise<CatalogEntryView[]> {
    return catalogSchema.parse(await this.#get(trainerPaths.catalog, token)).exercises;
  }

  async previewPlan(token: string, answers: PlanAnswersInput): Promise<PlanPreview> {
    const body = await this.#post(trainerPaths.planPreview, answers, ApiClient.#bearer(token));
    return planPreviewSchema.parse(body);
  }

  async planAlternatives(
    token: string,
    slug: string,
    equipment: PlanAnswersInput['equipment'],
  ): Promise<string[]> {
    const query = new URLSearchParams({ slug, equipment }).toString();
    const body = await this.#get(`${trainerPaths.planAlternatives}?${query}`, token);
    return alternativesSchema.parse(body).slugs;
  }

  async activePlan(token: string): Promise<ActivePlan | null> {
    return activePlanSchema.parse(await this.#get(trainerPaths.plan, token)).plan;
  }

  async savePlan(token: string, input: PlanSaveInput): Promise<ActivePlan> {
    const body = await this.#post(trainerPaths.plan, input, ApiClient.#bearer(token));
    return savedPlanSchema.parse(body).plan;
  }

  async changePlanLine(token: string, lineId: string, change: PlanLineChange): Promise<ActivePlan> {
    const path = trainingPath(trainerPaths.planLine, { id: lineId });
    const body = await this.#post(path, change, ApiClient.#bearer(token), 'PATCH');
    return savedPlanSchema.parse(body).plan;
  }

  /** Meus planos (016/FR-020): the active plan first. */
  async trainerPlans(token: string): Promise<PlanSummaryView[]> {
    return planListSchema.parse(await this.#get(trainerPaths.plans, token)).plans;
  }

  /** One plan's statistics over the time it was active (016/FR-021). */
  async trainerPlanStats(token: string, planId: string): Promise<PlanStatsView> {
    const path = trainingPath(trainerPaths.planStats, { id: planId });
    return planStatsSchema.parse(await this.#get(path, token));
  }

  async activateTrainerPlan(token: string, planId: string): Promise<void> {
    const path = trainingPath(trainerPaths.planActivate, { id: planId });
    await this.#post(path, {}, ApiClient.#bearer(token));
  }

  async archiveTrainerPlan(token: string, planId: string): Promise<void> {
    const path = trainingPath(trainerPaths.planArchive, { id: planId });
    await this.#post(path, {}, ApiClient.#bearer(token));
  }

  /** Training weekdays chosen by tapping (016/FR-022); null restores the default. */
  async setTrainerPlanWeekdays(
    token: string,
    planId: string,
    weekdays: number[] | null,
  ): Promise<void> {
    const path = trainingPath(trainerPaths.planWeekdays, { id: planId });
    await this.#post(path, { weekdays }, ApiClient.#bearer(token), 'PUT');
  }

  async trainerToday(token: string): Promise<TodayViewBody> {
    return trainerTodaySchema.parse(await this.#get(trainerPaths.today, token));
  }

  async trainerEvolution(token: string, weeks: number): Promise<EvolutionBody> {
    const body = await this.#get(`${trainerPaths.evolution}?weeks=${weeks}`, token);
    return trainerEvolutionSchema.parse(body);
  }

  async trainerPerformance(token: string, weeks: number): Promise<FactView[]> {
    const body = await this.#get(`${trainerPaths.performance}?weeks=${weeks}`, token);
    return performanceSchema.parse(body).facts;
  }

  async openTrainingSession(token: string, input: OpenDraftInput = {}): Promise<TrainingSession> {
    const body = await this.#post(trainingPaths.memberSessions, input, ApiClient.#bearer(token));
    return sessionSchema.parse(body);
  }

  async trainingSession(token: string, id: string): Promise<TrainingSession> {
    const path = trainingPath(trainingPaths.memberSession, { id });
    return sessionSchema.parse(await this.#get(path, token));
  }

  async logTrainingSet(
    token: string,
    sessionId: string,
    input: SetInput,
  ): Promise<TrainingSetRecord> {
    const path = trainingPath(trainingPaths.memberSessionSets, { id: sessionId });
    return setRecordSchema.parse(await this.#post(path, input, ApiClient.#bearer(token)));
  }

  async completeTrainingSession(token: string, sessionId: string): Promise<TrainingSession> {
    const path = trainingPath(trainingPaths.memberSessionComplete, { id: sessionId });
    return sessionSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async trainingHistory(token: string): Promise<TrainingSession[]> {
    const body = await this.#get(trainingPaths.memberHistory, token);
    return historySchema.parse(body).sessions;
  }

  async trainingVolume(token: string): Promise<VolumeView> {
    const body = await this.#get(trainingPaths.memberVolume, token);
    return volumeSchema.parse(body);
  }

  async trainingRecords(token: string): Promise<RecordViewRow[]> {
    const body = await this.#get(trainingPaths.memberRecords, token);
    return recordsSchema.parse(body).records;
  }

  /** The member's latest completed set for the exercise, or null; labeled history. */
  async previousSet(
    token: string,
    exerciseName: string,
  ): Promise<z.infer<typeof previousSetSchema>['previous']> {
    const query = new URLSearchParams({ exercise: exerciseName }).toString();
    const body = await this.#get(`${trainingPaths.memberPreviousSet}?${query}`, token);
    return previousSetSchema.parse(body).previous;
  }

  async trainingSuggestions(token: string, sessionId: string): Promise<Suggestion[]> {
    const path = trainingPath(trainingPaths.memberSessionSuggestions, { id: sessionId });
    return suggestionsSchema.parse(await this.#get(path, token)).suggestions;
  }

  async acceptSuggestion(
    token: string,
    sessionId: string,
    exerciseName: string,
  ): Promise<{ lineId: string; targetLoadKg: number }> {
    const path = trainingPath(trainingPaths.memberSuggestionAccept, { id: sessionId });
    const body = await this.#post(path, { exerciseName }, ApiClient.#bearer(token));
    return suggestionAcceptSchema.parse(body);
  }

  async dismissSuggestion(token: string, sessionId: string, exerciseName: string): Promise<void> {
    const path = trainingPath(trainingPaths.memberSuggestionDismiss, { id: sessionId });
    await this.#post(path, { exerciseName }, ApiClient.#bearer(token));
  }

  async trainingPreferences(token: string): Promise<TrainingPreferencesView> {
    const body = await this.#get(trainingPaths.memberPreferences, token);
    return preferencesSchema.parse(body);
  }

  async updateTrainingPreferences(
    token: string,
    input: PreferencesInput,
  ): Promise<TrainingPreferencesView> {
    const body = await this.#post(
      trainingPaths.memberPreferences,
      input,
      ApiClient.#bearer(token),
      'PUT',
    );
    return preferencesSchema.parse(body);
  }

  /** The plate breakdown for a load on the member's bar; null when the load is invalid. */
  async trainingPlates(token: string, loadKg: number): Promise<PlateBreakdownView | null> {
    const body = await this.#get(`${trainingPaths.memberPlates}?loadKg=${loadKg}`, token);
    return platesSchema.parse(body).plates;
  }

  async logTrainingWeight(
    token: string,
    weightKg: number,
  ): Promise<{ localDay: string; weightKg: number }> {
    const body = await this.#post(
      trainingPaths.memberWeight,
      { weightKg },
      ApiClient.#bearer(token),
    );
    return weightResultSchema.parse(body);
  }

  /** Issues a new follow code; earlier codes stop working. */
  async issueFollowCode(token: string): Promise<string> {
    const body = await this.#post(trainingPaths.memberFollowCode, {}, ApiClient.#bearer(token));
    return followCodeSchema.parse(body).code;
  }

  async trainingFollows(token: string): Promise<Follow[]> {
    const body = await this.#get(trainingPaths.memberFollows, token);
    return followListSchema.parse(body).follows;
  }

  async requestFollow(token: string, code: string): Promise<Follow> {
    const body = await this.#post(
      trainingPaths.memberFollowRequests,
      { code },
      ApiClient.#bearer(token),
    );
    return followSchema.parse(body);
  }

  async answerFollow(token: string, followId: string, verdict: 'accepted' | 'rejected'): Promise<Follow> {
    const path = trainingPath(trainingPaths.memberFollowAnswer, { id: followId });
    return followSchema.parse(await this.#post(path, { verdict }, ApiClient.#bearer(token)));
  }

  async revokeFollower(token: string, followerId: string): Promise<void> {
    const path = trainingPath(trainingPaths.memberFollowRevoke, { id: followerId });
    await this.#post(path, {}, ApiClient.#bearer(token));
  }

  async withdrawFollow(token: string, authorId: string): Promise<void> {
    const path = trainingPath(trainingPaths.memberFollowWithdraw, { id: authorId });
    await this.#post(path, {}, ApiClient.#bearer(token));
  }

  async liftFollowBlock(token: string, followerId: string): Promise<void> {
    const path = trainingPath(trainingPaths.memberFollowLiftBlock, { id: followerId });
    await this.#post(path, {}, ApiClient.#bearer(token));
  }

  async publishTrainingPost(token: string, sessionId: string): Promise<TrainingPost> {
    const body = await this.#post(
      trainingPaths.memberPosts,
      { sessionId },
      ApiClient.#bearer(token),
    );
    return postSchema.parse(body);
  }

  async trainingFeed(token: string, authorId: string): Promise<TrainingPost[]> {
    const path = trainingPath(trainingPaths.memberFeed, { authorId });
    return postListSchema.parse(await this.#get(path, token)).posts;
  }

  async trainingPost(token: string, postId: string): Promise<TrainingPostView> {
    const path = trainingPath(trainingPaths.memberPost, { id: postId });
    return postViewSchema.parse(await this.#get(path, token));
  }

  async withdrawTrainingPost(token: string, postId: string): Promise<void> {
    const path = trainingPath(trainingPaths.memberPostWithdraw, { id: postId });
    await this.#post(path, {}, ApiClient.#bearer(token));
  }

  async commentTrainingPost(token: string, postId: string, body: string): Promise<TrainingComment> {
    const path = trainingPath(trainingPaths.memberPostComments, { id: postId });
    return commentViewSchema.parse(await this.#post(path, { body }, ApiClient.#bearer(token)));
  }

  async deleteTrainingComment(token: string, commentId: string): Promise<void> {
    const path = trainingPath(trainingPaths.memberComment, { id: commentId });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async reactToPost(token: string, postId: string, kind: string): Promise<void> {
    const path = trainingPath(trainingPaths.memberPostReaction, { id: postId });
    await this.#post(path, { kind }, ApiClient.#bearer(token), 'PUT');
  }

  async trainingShare(token: string): Promise<{ shareWithOwner: boolean }> {
    return shareSchema.parse(await this.#get(trainingPaths.memberShare, token));
  }

  async updateTrainingShare(
    token: string,
    shareWithOwner: boolean,
  ): Promise<{ shareWithOwner: boolean }> {
    const body = await this.#post(
      trainingPaths.memberShare,
      { shareWithOwner },
      ApiClient.#bearer(token),
      'PUT',
    );
    return shareSchema.parse(body);
  }

  /** Sessions of a same-group member who turned the share on; 403 while the share is off. */
  async sharedMemberSessions(token: string, memberId: string): Promise<TrainingSession[]> {
    const path = trainingPath(trainingPaths.memberSharedSessions, { id: memberId });
    return historySchema.parse(await this.#get(path, token)).sessions;
  }

  async exportTraining(token: string): Promise<TrainingExportView> {
    return trainingExportSchema.parse(await this.#get(trainingPaths.memberExport, token));
  }

  async deleteTrainingData(token: string): Promise<void> {
    await this.#post(trainingPaths.memberData, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async adminTrainingPrograms(token: string): Promise<AdminProgram[]> {
    const body = await this.#get(trainingPaths.adminPrograms, token);
    return adminProgramListSchema.parse(body).programs;
  }

  async adminTrainingExercises(token: string): Promise<AdminExercise[]> {
    const body = await this.#get(trainingPaths.adminExercises, token);
    return adminExerciseListSchema.parse(body).exercises;
  }

  async adminEditTrainingProgram(
    token: string,
    id: string,
    patch: ProgramPatch,
  ): Promise<AdminProgram> {
    const path = trainingPath(trainingPaths.adminProgram, { id });
    const body = await this.#post(path, patch, ApiClient.#bearer(token), 'PUT');
    return adminProgramSchema.parse(body);
  }

  async adminRetireTrainingProgram(token: string, id: string): Promise<AdminProgram> {
    const path = trainingPath(trainingPaths.adminProgramRetire, { id });
    return adminProgramSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async adminConfirmTrainingProgram(
    token: string,
    id: string,
    fields: string[],
  ): Promise<AdminProgram> {
    const path = trainingPath(trainingPaths.adminProgramConfirm, { id });
    const body = await this.#post(path, { fields }, ApiClient.#bearer(token));
    return adminProgramSchema.parse(body);
  }

  async adminEditTrainingExercise(
    token: string,
    id: string,
    patch: ExercisePatch,
  ): Promise<AdminExercise> {
    const path = trainingPath(trainingPaths.adminExercise, { id });
    const body = await this.#post(path, patch, ApiClient.#bearer(token), 'PUT');
    return adminExerciseSchema.parse(body);
  }

  async adminRetireTrainingExercise(token: string, id: string): Promise<AdminExercise> {
    const path = trainingPath(trainingPaths.adminExerciseRetire, { id });
    return adminExerciseSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async adminTrainingLaunch(token: string): Promise<{ launched: boolean }> {
    return launchSchema.parse(await this.#get(trainingPaths.adminLaunch, token));
  }

  async adminChangeTrainingLaunch(
    token: string,
    input: LaunchInput,
  ): Promise<{ launched: boolean }> {
    const body = await this.#post(trainingPaths.adminLaunch, input, ApiClient.#bearer(token), 'PUT');
    return launchSchema.parse(body);
  }

  /** Public navigation summaries; no account, source identifiers, or member data (007/FR-015). */
  async publicProgramCatalog(): Promise<PublicProgramCatalog> {
    return publicProgramCatalogSchema.parse(await this.#get(trainingPaths.publicPrograms));
  }

  async publicExerciseCatalog(): Promise<PublicExerciseCatalog> {
    return publicExerciseCatalogSchema.parse(await this.#get(trainingPaths.publicExercises));
  }

  /** A public program page with its robots directive, or null when it is not found. */
  async publicProgramPage(id: string): Promise<ProgramPage | null> {
    try {
      const body = await this.#get(trainingPath(trainingPaths.publicProgram, { id }));
      return programPageSchema.parse(body);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 404) {
        return null;
      }
      throw failure;
    }
  }

  /** A public exercise page with its robots directive, or null when it is not found. */
  async publicExercisePage(name: string): Promise<ExercisePage | null> {
    try {
      const body = await this.#get(trainingPath(trainingPaths.publicExercise, { name }));
      return exercisePageSchema.parse(body);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 404) {
        return null;
      }
      throw failure;
    }
  }

  /** The training paths the sitemap may list; empty while the launch switch is off. */
  async publicTrainingSitemap(): Promise<string[]> {
    return sitemapSchema.parse(await this.#get(trainingPaths.publicSitemap)).entries;
  }

  // Nutrition routes (008): member diary, target, settings, measurements, and profile.

  /** Member food search by name or alias (008/FR-013, T-104). */
  async nutritionFoods(token: string, query: string, category?: string): Promise<FoodView[]> {
    const within = category === undefined ? '' : `&category=${encodeURIComponent(category)}`;
    const url = `${nutritionPaths.memberFoods}?q=${encodeURIComponent(query)}${within}`;
    return foodListSchema.parse(await this.#get(url, token)).foods;
  }

  async nutritionDiary(token: string, day?: string): Promise<DiaryEntryView[]> {
    const suffix = day === undefined ? '' : `?day=${encodeURIComponent(day)}`;
    const url = `${nutritionPaths.memberDiary}${suffix}`;
    return diaryListSchema.parse(await this.#get(url, token)).entries;
  }

  async logDiaryEntry(token: string, input: DiaryLogInput): Promise<DiaryEntryView> {
    const body = await this.#post(nutritionPaths.memberDiary, input, ApiClient.#bearer(token));
    return diaryEntryViewSchema.parse(body);
  }

  async editDiaryEntry(
    token: string,
    id: string,
    edit: DiaryEditInput,
  ): Promise<DiaryEntryView> {
    const path = nutritionPath(nutritionPaths.memberDiaryEntry, { id });
    const body = await this.#post(path, edit, ApiClient.#bearer(token), 'PATCH');
    return diaryEntryViewSchema.parse(body);
  }

  async deleteDiaryEntry(token: string, id: string, keepalive = false): Promise<void> {
    const path = nutritionPath(nutritionPaths.memberDiaryEntry, { id });
    await this.#call(path, {
      method: 'DELETE',
      headers: { accept: 'application/json', ...ApiClient.#bearer(token) },
      keepalive,
    });
  }

  /** One day with its target, balance, water, and week (014/FR-005). */
  async nutritionDay(token: string, day?: string): Promise<NutritionDayView> {
    const suffix = day === undefined ? '' : `?day=${encodeURIComponent(day)}`;
    return nutritionDaySchema.parse(await this.#get(`${nutritionPaths.memberDay}${suffix}`, token));
  }

  /** A preset ending today, or a chosen range, with the period before it (014/FR-020). */
  async nutritionEvolution(
    token: string,
    range: { days: number } | { from: string; to: string },
    compare = false,
  ): Promise<EvolutionView> {
    const query = new URLSearchParams({
      ...('days' in range ? { days: String(range.days) } : range),
      ...(compare ? { compare: '1' } : {}),
    });
    return evolutionSchema.parse(
      await this.#get(`${nutritionPaths.memberEvolution}?${query}`, token),
    );
  }

  async addTimelineNote(token: string, input: TimelineNoteInput): Promise<{ id: string }> {
    const body = await this.#post(nutritionPaths.memberMarks, input, ApiClient.#bearer(token));
    return z.object({ id: z.string().min(1) }).parse(body);
  }

  async removeTimelineNote(token: string, id: string): Promise<void> {
    const path = nutritionPath(nutritionPaths.memberMark, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async setWeightGoal(token: string, weightKg: number | null): Promise<void> {
    await this.#post(nutritionPaths.memberGoals, { weightKg }, ApiClient.#bearer(token), 'PUT');
  }

  /** Every food of a meal in one step (014/FR-002). */
  async logMeal(token: string, input: MealLogInput): Promise<DiaryEntryView[]> {
    const body = await this.#post(nutritionPaths.memberMeals, input, ApiClient.#bearer(token));
    return diaryListSchema.parse(body).entries;
  }

  async copyDiary(token: string, input: DiaryCopyInput): Promise<DiaryCopyResult> {
    return diaryCopyResultSchema.parse(
      await this.#post(nutritionPaths.memberDiaryCopies, input, ApiClient.#bearer(token)),
    );
  }

  async mealPhotoAccess(token: string): Promise<MealPhotoAccessView> {
    return mealPhotoAccessSchema.parse(await this.#get(nutritionPaths.memberMealPhoto, token));
  }

  /** Accepts or withdraws the notice of the meal photo (021/FR-013). */
  async acceptMealPhoto(token: string, accepted: boolean): Promise<MealPhotoAccessView> {
    return mealPhotoAccessSchema.parse(await this.#post(
      nutritionPaths.memberMealPhoto,
      { accepted },
      ApiClient.#bearer(token),
      'PUT',
    ));
  }

  /** Proposes the foods of a photo. Nothing is saved (021/FR-011). */
  async proposeMeal(token: string, dataBase64: string): Promise<MealProposalView> {
    return mealProposalSchema.parse(await this.#post(
      nutritionPaths.memberMealPhotoProposals,
      { dataBase64 },
      ApiClient.#bearer(token),
    ));
  }

  async foodShelf(token: string): Promise<FoodShelfView> {
    return foodShelfSchema.parse(await this.#get(nutritionPaths.memberShelf, token));
  }

  /** Writes a new own food, or replaces the one the id names (014/FR-012). */
  async saveOwnFood(token: string, input: OwnFoodInput, id?: string): Promise<ShelfFood> {
    const path = id === undefined
      ? nutritionPaths.memberOwnFoods
      : nutritionPath(nutritionPaths.memberOwnFood, { id });
    return shelfFoodSchema.parse(
      await this.#post(path, input, ApiClient.#bearer(token), id === undefined ? 'POST' : 'PUT'),
    );
  }

  async deleteOwnFood(token: string, id: string, keepalive = false): Promise<void> {
    const path = nutritionPath(nutritionPaths.memberOwnFood, { id });
    await this.#call(path, {
      method: 'DELETE',
      headers: { accept: 'application/json', ...ApiClient.#bearer(token) },
      keepalive,
    });
  }

  async setFavoriteFood(token: string, input: FavoriteInput): Promise<void> {
    await this.#post(nutritionPaths.memberFavorites, input, ApiClient.#bearer(token), 'PUT');
  }

  async setAvoidedFood(token: string, input: AvoidedInput): Promise<void> {
    await this.#post(nutritionPaths.memberAvoided, input, ApiClient.#bearer(token), 'PUT');
  }

  async addFoodMeasure(token: string, input: MeasureInput): Promise<FoodMeasure> {
    return foodMeasureSchema.parse(
      await this.#post(nutritionPaths.memberMeasures, input, ApiClient.#bearer(token)),
    );
  }

  async deleteFoodMeasure(token: string, id: string): Promise<void> {
    const path = nutritionPath(nutritionPaths.memberMeasure, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  /** Writes a new saved meal, or replaces the one the id names, and answers its id (014/FR-045). */
  async saveMeal(token: string, input: SavedMealInput, id?: string): Promise<string> {
    const path = id === undefined
      ? nutritionPaths.memberSavedMeals
      : nutritionPath(nutritionPaths.memberSavedMeal, { id });
    return savedIdSchema.parse(
      await this.#post(path, input, ApiClient.#bearer(token), id === undefined ? 'POST' : 'PUT'),
    ).id;
  }

  /** Deletes a saved meal and answers what it was tied to, which an undo sends back. */
  async deleteSavedMeal(token: string, id: string): Promise<MealTies> {
    const path = nutritionPath(nutritionPaths.memberSavedMeal, { id });
    return mealTiesSchema.parse(
      await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE'),
    );
  }

  /** Records water and answers the id of the record. */
  async addWater(token: string, input: WaterInput): Promise<string> {
    return savedIdSchema.parse(
      await this.#post(nutritionPaths.memberWater, input, ApiClient.#bearer(token)),
    ).id;
  }

  /** Removes a record of water and answers how much it had. */
  async removeWater(token: string, id: string): Promise<number> {
    const path = nutritionPath(nutritionPaths.memberWaterEntry, { id });
    return waterRemovedSchema.parse(
      await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE'),
    ).millilitres;
  }

  async setWaterGoal(token: string, waterMl: number | null): Promise<void> {
    await this.#post(nutritionPaths.memberGoals, { waterMl }, ApiClient.#bearer(token), 'PUT');
  }

  /** The owner diary read of 008/FR-015, denied while the share flag is off. */
  async nutritionSharedDiary(
    token: string,
    memberId: string,
    day: string,
  ): Promise<DiaryEntryView[]> {
    const path = nutritionPath(nutritionPaths.memberSharedDiary, { id: memberId });
    const url = `${path}?day=${encodeURIComponent(day)}`;
    return diaryListSchema.parse(await this.#get(url, token)).entries;
  }

  async nutritionTarget(token: string): Promise<TargetView> {
    return targetViewSchema.parse(await this.#get(nutritionPaths.memberTarget, token));
  }

  /** The target of settings that are not saved (014/AC-040.2). */
  async previewNutritionTarget(token: string, patch: SettingsPatchInput): Promise<TargetView> {
    const body = await this.#post(
      nutritionPaths.memberTargetPreview,
      patch,
      ApiClient.#bearer(token),
    );
    return targetViewSchema.parse(body);
  }

  async nutritionDiets(token: string): Promise<DietListView> {
    return dietListSchema.parse(await this.#get(nutritionPaths.memberDiets, token));
  }

  async nutritionDiet(token: string, slug: string): Promise<DietPageView> {
    return dietPageSchema.parse(
      await this.#get(nutritionPath(nutritionPaths.memberDiet, { slug }), token),
    );
  }

  async nutritionDietDay(
    token: string,
    slug: string,
    query: { day?: string; kind?: 'training' | 'rest' } = {},
  ): Promise<DietDayView> {
    const params = new URLSearchParams();
    if (query.day) params.set('day', query.day);
    if (query.kind) params.set('kind', query.kind);
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return dietDaySchema.parse(
      await this.#get(`${nutritionPath(nutritionPaths.memberDietDay, { slug })}${suffix}`, token),
    );
  }

  async nutritionDietRecipes(
    token: string,
    filter: {
      diet?: string; occasion?: string; q?: string; after?: string; limit?: number;
    } = {},
  ): Promise<DietRecipeListView> {
    const query = new URLSearchParams();
    if (filter.diet) query.set('diet', filter.diet);
    if (filter.occasion) query.set('occasion', filter.occasion);
    if (filter.q) query.set('q', filter.q);
    if (filter.after) query.set('after', filter.after);
    if (filter.limit) query.set('limit', String(filter.limit));
    const suffix = query.size > 0 ? `?${query.toString()}` : '';
    return dietRecipeListSchema.parse(
      await this.#get(`${nutritionPaths.memberDietRecipes}${suffix}`, token),
    );
  }

  async nutritionDietRecipe(token: string, id: string): Promise<DietRecipeView> {
    return dietRecipeSchema.parse(
      await this.#get(nutritionPath(nutritionPaths.memberDietRecipe, { id }), token),
    );
  }

  async copyDietRecipe(token: string, id: string): Promise<{ id: string }> {
    return dietCopySchema.parse(await this.#post(
      nutritionPath(nutritionPaths.memberDietRecipeCopy, { id }),
      {},
      ApiClient.#bearer(token),
    ));
  }

  async saveDietChoice(token: string, input: DietChoiceInput): Promise<void> {
    await this.#post(nutritionPaths.memberDietChoice, input, ApiClient.#bearer(token), 'PUT');
  }

  async dismissDietSuggestion(token: string): Promise<void> {
    await this.#post(nutritionPaths.memberDietSuggestion, {}, ApiClient.#bearer(token), 'PUT');
  }

  async dietTags(token: string): Promise<{ meals: { id: string; diets: string[] }[] }> {
    return dietTagsSchema.parse(await this.#get(nutritionPaths.memberDietTags, token));
  }

  async saveDietTags(token: string, id: string, input: DietTagsInput): Promise<void> {
    await this.#post(
      nutritionPath(nutritionPaths.memberSavedMealDiets, { id }),
      input,
      ApiClient.#bearer(token),
      'PUT',
    );
  }

  async nutritionAssessment(token: string): Promise<AssessmentView> {
    return assessmentViewSchema.parse(await this.#get(nutritionPaths.memberAssessment, token));
  }

  async saveNutritionAssessment(token: string, input: AssessmentInput): Promise<AssessmentView> {
    const body = await this.#post(nutritionPaths.memberAssessment, input, ApiClient.#bearer(token), 'PUT');
    return assessmentViewSchema.parse(body);
  }

  /** How a day went; with every answer empty the day keeps no record (014/FR-060). */
  async saveCheckIn(token: string, input: DayCheckIn): Promise<void> {
    await this.#post(nutritionPaths.memberCheckIns, input, ApiClient.#bearer(token), 'PUT');
  }

  async nutritionReminders(token: string): Promise<RemindersView> {
    return remindersSchema.parse(await this.#get(nutritionPaths.memberReminders, token));
  }

  async saveNutritionReminders(token: string, input: RemindersView): Promise<RemindersView> {
    const body = await this.#post(nutritionPaths.memberReminders, input, ApiClient.#bearer(token), 'PUT');
    return remindersSchema.parse(body);
  }

  /** The week of a day, planned (014/FR-041). */
  async nutritionPlan(token: string, day?: string): Promise<PlanView> {
    const query = day === undefined ? '' : `?${new URLSearchParams({ day })}`;
    return planViewSchema.parse(await this.#get(`${nutritionPaths.memberPlan}${query}`, token));
  }

  /** Answers the foods as they are now in the plan, which is what undoing it expects. */
  async savePlannedMeal(token: string, input: PlanMealInput): Promise<PlanMealResult> {
    return planMealResultSchema.parse(
      await this.#post(nutritionPaths.memberPlanMeals, input, ApiClient.#bearer(token), 'PUT'),
    );
  }

  /** The next meal of a day, and the dishes that fit it (029/FR-010). */
  async homeFoods(token: string): Promise<HomeFoodsView> {
    return homeFoodsSchema.parse(await this.#get(nutritionPaths.memberHomeFoods, token));
  }

  /** Writes the whole set of foods at home (029/FR-030). */
  async saveHomeFoods(token: string, input: HomeFoodsInput): Promise<void> {
    await this.#post(nutritionPaths.memberHomeFoods, input, ApiClient.#bearer(token), 'PUT');
  }

  async kitchen(
    token: string,
    page: { diet?: string | null; limit: number; after?: string | null },
  ): Promise<KitchenPageView> {
    const query = new URLSearchParams({
      limit: String(page.limit),
      ...(page.diet ? { diet: page.diet } : {}),
      ...(page.after ? { after: page.after } : {}),
    });
    return kitchenPageSchema.parse(await this.#get(`${nutritionPaths.memberKitchen}?${query}`, token));
  }

  async nextMeal(token: string, day: string): Promise<NextMealView> {
    const query = new URLSearchParams({ day });
    return nextMealSchema.parse(await this.#get(`${nutritionPaths.memberNextMeal}?${query}`, token));
  }

  /** Fills the free meals of the week of a day (029/FR-023). */
  async fillPlan(token: string, localDay: string): Promise<PlanFillView> {
    return planFillSchema.parse(
      await this.#post(nutritionPaths.memberPlanFills, { localDay }, ApiClient.#bearer(token)),
    );
  }

  /** Clears the meals of a fill that are still as it left them; answers how many. */
  async undoPlanFill(token: string, id: string): Promise<number> {
    const path = nutritionPath(nutritionPaths.memberPlanFill, { id });
    return planUnfillSchema.parse(
      await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE'),
    ).cleared;
  }

  async copyPlan(token: string, input: PlanCopyInput): Promise<PlanCopyResult> {
    return planCopyResultSchema.parse(
      await this.#post(nutritionPaths.memberPlanCopies, input, ApiClient.#bearer(token)),
    );
  }

  /** Gives meals back what they had, all of them or none (029/FR-005). */
  async restorePlan(token: string, input: PlanRestoreInput): Promise<void> {
    await this.#post(nutritionPaths.memberPlanCopies, input, ApiClient.#bearer(token), 'PUT');
  }

  /** New grams for the chosen foods; nothing is saved (014/AC-042.1). */
  async adjustPlan(token: string, input: PlanAdjustmentInput): Promise<PlanAdjustment> {
    return planAdjustmentSchema.parse(
      await this.#post(nutritionPaths.memberPlanAdjustments, input, ApiClient.#bearer(token)),
    );
  }

  async savePlanPortions(token: string, input: PlanPortionsInput): Promise<void> {
    await this.#post(nutritionPaths.memberPlanPortions, input, ApiClient.#bearer(token), 'PUT');
  }

  async closePlannedMeal(token: string, input: PlanOutcomeInput): Promise<void> {
    await this.#post(nutritionPaths.memberPlanOutcomes, input, ApiClient.#bearer(token));
  }

  async reopenPlannedMeal(token: string, day: string, slot: MealSlot): Promise<void> {
    const path = nutritionPath(nutritionPaths.memberPlanOutcome, { day, slot });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async tickShopping(token: string, input: ShoppingTickInput): Promise<void> {
    await this.#post(nutritionPaths.memberShopping, input, ApiClient.#bearer(token), 'PUT');
  }

  async nutritionSettings(token: string): Promise<SettingsView> {
    return settingsViewSchema.parse(await this.#get(nutritionPaths.memberSettings, token));
  }

  async updateNutritionSettings(token: string, patch: SettingsPatchInput): Promise<SettingsView> {
    const body = await this.#post(nutritionPaths.memberSettings, patch, ApiClient.#bearer(token), 'PUT');
    return settingsViewSchema.parse(body);
  }

  async nutritionProfile(token: string): Promise<ProfileView> {
    return profileViewSchema.parse(await this.#get(nutritionPaths.memberProfile, token));
  }

  async updateNutritionProfile(token: string, input: ProfileInput): Promise<ProfileView> {
    const body = await this.#post(nutritionPaths.memberProfile, input, ApiClient.#bearer(token), 'PUT');
    return profileViewSchema.parse(body);
  }

  async nutritionMeasurement(token: string, day?: string): Promise<MeasurementView> {
    const suffix = day === undefined ? '' : `?day=${encodeURIComponent(day)}`;
    const url = `${nutritionPaths.memberMeasurements}${suffix}`;
    return measurementViewSchema.parse(await this.#get(url, token));
  }

  async saveNutritionMeasurement(
    token: string,
    input: MeasurementSaveInput,
  ): Promise<MeasurementView> {
    const body = await this.#post(nutritionPaths.memberMeasurements, input, ApiClient.#bearer(token), 'PUT');
    return measurementViewSchema.parse(body);
  }

  async nutritionBodyFat(token: string): Promise<BodyFatResultView[]> {
    const body = await this.#get(nutritionPaths.memberBodyFat, token);
    return bodyFatViewSchema.parse(body).results;
  }

  async nutritionExport(token: string): Promise<NutritionExportView> {
    return nutritionExportSchema.parse(await this.#get(nutritionPaths.memberExport, token));
  }

  /** Purges only this member's nutrition rows; the group survives (008/AC-015.7). */
  async deleteNutritionData(token: string): Promise<void> {
    await this.#post(nutritionPaths.memberData, {}, ApiClient.#bearer(token), 'DELETE');
  }

  // Nutrition operator routes: catalog editing, provenance, estimates (008/FR-016).

  async adminNutritionFoods(token: string): Promise<FoodView[]> {
    return adminFoodListSchema.parse(await this.#get(nutritionPaths.adminFoods, token)).foods;
  }

  async adminCreateFood(token: string, draft: FoodDraftInput): Promise<FoodView> {
    const body = await this.#post(nutritionPaths.adminFoods, draft, ApiClient.#bearer(token));
    return foodViewSchema.parse(body);
  }

  async adminEditFood(token: string, id: string, patch: FoodPatchInput): Promise<FoodView> {
    const path = nutritionPath(nutritionPaths.adminFood, { id });
    const body = await this.#post(path, patch, ApiClient.#bearer(token), 'PUT');
    return foodViewSchema.parse(body);
  }

  async adminRetireFood(token: string, id: string): Promise<FoodView> {
    const path = nutritionPath(nutritionPaths.adminFoodRetire, { id });
    const body = await this.#post(path, {}, ApiClient.#bearer(token));
    return foodViewSchema.parse(body);
  }

  /** The provenance view of 003/FR-031: every contributing value, labeled. */
  async adminFoodProvenance(token: string, id: string): Promise<ProvenanceView> {
    const path = nutritionPath(nutritionPaths.adminFoodProvenance, { id });
    return provenanceSchema.parse(await this.#get(path, token));
  }

  async adminConfirmFoodField(
    token: string,
    id: string,
    input: ConfirmFoodFieldInput,
  ): Promise<FoodView> {
    const path = nutritionPath(nutritionPaths.adminFoodConfirm, { id });
    const body = await this.#post(path, input, ApiClient.#bearer(token));
    return foodViewSchema.parse(body);
  }

  /**
   * The operator records the calorie number they accept (008/FR-011, XNU-117).
   * The import snapshot is not rewritten here.
   */
  async adminAcceptCalories(token: string, id: string, calories: number): Promise<FoodView> {
    const path = nutritionPath(nutritionPaths.adminFoodCalories, { id });
    const body = await this.#post(path, { calories }, ApiClient.#bearer(token));
    return foodViewSchema.parse(body);
  }

  async adminSubmitFoodEstimate(
    token: string,
    id: string,
    input: EstimateInput,
  ): Promise<FoodView> {
    const path = nutritionPath(nutritionPaths.adminFoodEstimates, { id });
    const body = await this.#post(path, input, ApiClient.#bearer(token));
    return foodViewSchema.parse(body);
  }

  async adminAcceptFoodEstimate(token: string, id: string, nutrient: string): Promise<FoodView> {
    const path = nutritionPath(nutritionPaths.adminFoodEstimateAccept, { id, nutrient });
    const body = await this.#post(path, {}, ApiClient.#bearer(token));
    return foodViewSchema.parse(body);
  }

  /** The public food bank: name and category, never a source key. */
  async publicFoods(query = ''): Promise<PublicFoodSummary[]> {
    const q = query.trim();
    const path = q
      ? `${nutritionPaths.publicFoods}?q=${encodeURIComponent(q)}`
      : nutritionPaths.publicFoods;
    return publicFoodListSchema.parse(await this.#get(path)).foods;
  }

  /** The diets of the catalog, each with one sentence that says what it is. */
  async publicDiets(): Promise<PublicDiet[]> {
    return publicDietListSchema.parse(await this.#get(nutritionPaths.publicDiets)).diets;
  }

  /** A public food page with its indexing state, or null when it is not found. */
  async publicFoodPage(id: string): Promise<FoodPage | null> {
    try {
      const body = await this.#get(nutritionPath(nutritionPaths.publicFood, { id }));
      return foodPageSchema.parse(body);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 404) {
        return null;
      }
      throw failure;
    }
  }

  /** The food paths the sitemap may list; empty while the launch switch is off. */
  async publicNutritionSitemap(): Promise<string[]> {
    const url = nutritionPaths.publicNutritionSitemap;
    return nutritionSitemapSchema.parse(await this.#get(url)).entries;
  }

  async trainingRank(token: string): Promise<RankRow[]> {
    return rankListSchema.parse(await this.#get(coachPaths.rank, token)).rows;
  }

  async cycleBoard(token: string): Promise<z.infer<typeof cycleBoardSchema>> {
    const body = await this.#get(coachPaths.cycleEstimate, token);
    return cycleBoardSchema.parse(body);
  }

  async cycleEstimatePreview(token: string, input: {
    doseText?: string | null;
    frequencyText?: string | null;
    durationText?: string | null;
    vialText?: string | null;
    reconstitutedText?: string | null;
    priceUsd?: number | null;
    secondPriceUsd?: number | null;
    compoundName?: string | null;
  }): Promise<z.infer<typeof cycleEstimateResponseSchema>> {
    const body = await this.#post(coachPaths.cycleEstimatePreview, input, ApiClient.#bearer(token));
    return cycleEstimateResponseSchema.parse(body);
  }

  async savedCycleEstimates(token: string): Promise<z.infer<typeof savedEstimateListSchema>['estimates']> {
    const body = await this.#get(coachPaths.cycleEstimates, token);
    return savedEstimateListSchema.parse(body).estimates;
  }

  async cycleEstimate(token: string, input: {
    doseText?: string | null;
    frequencyText?: string | null;
    durationText?: string | null;
    vialText?: string | null;
    reconstitutedText?: string | null;
    priceUsd?: number | null;
    secondPriceUsd?: number | null;
    compoundName?: string | null;
    productId?: string | null;
  }): Promise<z.infer<typeof cycleEstimateResponseSchema>> {
    const body = await this.#post(coachPaths.cycleEstimate, input, ApiClient.#bearer(token));
    return cycleEstimateResponseSchema.parse(body);
  }

  async adminProductCitations(token: string, id: string) {
    const path = catalogPath(coachPaths.citations, { id });
    return citationListSchema.parse(await this.#get(path, token)).citations;
  }

  async publicCitations(id: string): Promise<{
    chemicalKey: string;
    citationClass: string;
    title: string;
    journal: string | null;
    year: number | null;
    publicId: string | null;
    fact: string;
    labeledCommunity: boolean;
  }[]> {
    const path = catalogPath(coachPaths.publicCitations, { id });
    return citationListSchema.parse(await this.#get(path)).citations;
  }

  async adminProductRecommendations(token: string, id: string) {
    const path = catalogPath(coachPaths.productRecommendations, { id });
    return recommendationListSchema.parse(await this.#get(path, token));
  }

  async adminSaveProductRecommendation(
    token: string,
    id: string,
    input: z.infer<typeof recommendationInputSchema>,
  ) {
    const path = catalogPath(coachPaths.productRecommendations, { id });
    return recommendationViewSchema.parse(await this.#post(path, input, ApiClient.#bearer(token)));
  }

  async adminDeleteProductRecommendation(
    token: string,
    id: string,
    recommendationId: string,
  ): Promise<void> {
    const path = catalogPath(coachPaths.productRecommendation, {
      id, recommendation: recommendationId,
    });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async adminArticleRecommendations(token: string, id: string) {
    const path = catalogPath(coachPaths.articleRecommendations, { id });
    return recommendationListSchema.parse(await this.#get(path, token));
  }

  async adminSaveArticleRecommendation(
    token: string,
    id: string,
    input: z.infer<typeof recommendationInputSchema>,
  ) {
    const path = catalogPath(coachPaths.articleRecommendations, { id });
    return recommendationViewSchema.parse(await this.#post(path, input, ApiClient.#bearer(token)));
  }

  async adminDeleteArticleRecommendation(
    token: string,
    id: string,
    recommendationId: string,
  ): Promise<void> {
    const path = catalogPath(coachPaths.articleRecommendation, {
      id, recommendation: recommendationId,
    });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async publicProductRecommendations(id: string) {
    const path = catalogPath(coachPaths.publicProductRecommendations, { id });
    return publicRecommendationListSchema.parse(await this.#get(path)).recommendations;
  }

  async publicArticleRecommendations(slug: string) {
    const path = catalogPath(coachPaths.publicArticleRecommendations, { slug });
    return publicRecommendationListSchema.parse(await this.#get(path)).recommendations;
  }

  async publicExerciseVideo(name: string): Promise<VideoState | null> {
    try {
      const path = catalogPath(coachPaths.publicExerciseVideo, { name: encodeURIComponent(name) });
      return videoStateSchema.parse(await this.#get(path));
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.status === 404) {
        return null;
      }
      throw failure;
    }
  }

  async memberPosts(token: string, area: 'looksmaxxing' | 'blog'): Promise<MemberPostView[]> {
    const url = `${coachPaths.posts}?area=${area}`;
    return memberPostListSchema.parse(await this.#get(url, token)).posts;
  }

  async writeMemberPost(
    token: string,
    input: { area: 'looksmaxxing' | 'blog'; title: string; body: string },
  ): Promise<MemberPostView> {
    const body = await this.#post(coachPaths.posts, input, ApiClient.#bearer(token));
    return memberPostSchema.parse(body);
  }

  async reviseMemberPost(
    token: string,
    id: string,
    input: { title: string; body: string },
  ): Promise<MemberPostView> {
    const path = catalogPath(coachPaths.post, { id });
    const body = await this.#post(path, input, ApiClient.#bearer(token), 'PATCH');
    return memberPostSchema.parse(body);
  }

  async deleteMemberPost(token: string, id: string): Promise<void> {
    const path = catalogPath(coachPaths.post, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async closeAccount(
    token: string,
    proof: { password?: string; idToken?: string },
  ): Promise<{ deletedGroup: boolean; ownerAccountId: string | null }> {
    const body = await this.#post(coachPaths.account, proof, ApiClient.#bearer(token), 'DELETE');
    return z.object({
      deletedGroup: z.boolean(),
      ownerAccountId: z.string().nullable(),
    }).parse(body);
  }

  /** Protocol detail, adherence, and adjustments (012/FR-001, FR-003, FR-004). */
  async saveProtocolDetail(
    token: string,
    id: string,
    input: ProtocolDetail,
  ): Promise<Protocol> {
    const path = catalogPath(schedulePaths.detail, { id });
    return protocolSchema.parse(await this.#post(path, input, ApiClient.#bearer(token), 'PATCH'));
  }

  async protocolAdherence(token: string, id: string): Promise<Adherence> {
    const path = catalogPath(schedulePaths.adherence, { id });
    return adherenceSchema.parse(await this.#get(path, token));
  }

  async protocolAdjustments(token: string, id: string): Promise<Adjustment[]> {
    const path = catalogPath(schedulePaths.adjustments, { id });
    return adjustmentListSchema.parse(await this.#get(path, token)).adjustments;
  }

  /** Weight records and progress photos (012/FR-010..FR-013). */
  async progress(token: string, memberId?: string): Promise<ProgressList> {
    const query = memberId ? `?${new URLSearchParams({ memberId }).toString()}` : '';
    return progressListSchema.parse(await this.#get(`${progressPaths.records}${query}`, token));
  }

  async saveWeight(
    token: string,
    day: string,
    input: PutWeight,
  ): Promise<WeightRecord> {
    const path = catalogPath(progressPaths.day, { day });
    putWeightSchema.parse(input);
    const body = await this.#post(path, input, ApiClient.#bearer(token), 'PUT');
    return weightRecordSchema.parse(body);
  }

  async deleteWeight(token: string, day: string, memberId: string): Promise<void> {
    const path = catalogPath(progressPaths.day, { day });
    const query = new URLSearchParams({ memberId }).toString();
    await this.#post(`${path}?${query}`, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async addProgressPhoto(token: string, day: string, input: AddPhoto): Promise<WeightRecord> {
    const path = catalogPath(progressPaths.photos, { day });
    addPhotoSchema.parse(input);
    const body = await this.#post(path, input, ApiClient.#bearer(token));
    return weightRecordSchema.parse(body);
  }

  async deleteProgressPhoto(token: string, id: string): Promise<void> {
    const path = catalogPath(progressPaths.photo, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  /** Lab results (012/FR-020, FR-021); the answer names the member the list belongs to. */
  async exams(
    token: string,
    memberId?: string,
  ): Promise<{ memberId: string; results: LabResult[] }> {
    const query = memberId ? `?${new URLSearchParams({ memberId }).toString()}` : '';
    return labListSchema.parse(await this.#get(`${labPaths.exams}${query}`, token));
  }

  async addExam(token: string, input: NewLabResult): Promise<LabResult> {
    return labResultSchema.parse(await this.#post(labPaths.exams, input, ApiClient.#bearer(token)));
  }

  async editExam(
    token: string,
    id: string,
    input: { values: { analyte: string; value: string; unit: string }[] },
  ): Promise<LabResult> {
    const path = catalogPath(labPaths.exam, { id });
    return labResultSchema.parse(await this.#post(path, input, ApiClient.#bearer(token), 'PUT'));
  }

  async deleteExam(token: string, id: string): Promise<void> {
    const path = catalogPath(labPaths.exam, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  /** Sealed lab result proposals (001/FR-040, decision 0019 item 19). */
  async examProposals(
    token: string,
    memberId?: string,
  ): Promise<{ memberId: string; proposals: LabProposal[] }> {
    const query = memberId ? `?${new URLSearchParams({ memberId }).toString()}` : '';
    return labProposalListSchema.parse(await this.#get(`${labPaths.examProposals}${query}`, token));
  }

  async proposeExam(token: string, input: NewLabProposal): Promise<LabProposal> {
    return labProposalSchema.parse(
      await this.#post(labPaths.examProposals, input, ApiClient.#bearer(token)),
    );
  }

  async confirmExamProposal(
    token: string,
    id: string,
    input: ConfirmLabProposal,
  ): Promise<LabResult> {
    const path = catalogPath(labPaths.examProposalConfirm, { id });
    return labResultSchema.parse(await this.#post(path, input, ApiClient.#bearer(token)));
  }

  async discardExamProposal(token: string, id: string): Promise<void> {
    const path = catalogPath(labPaths.examProposal, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  /** Orders, spending, and the exchange rate (012/FR-030..FR-033). */
  async orders(token: string): Promise<Order[]> {
    return orderListSchema.parse(await this.#get(orderPaths.orders, token)).orders;
  }

  async addOrder(token: string, input: NewOrder): Promise<Order> {
    newOrderSchema.parse(input);
    return orderSchema.parse(await this.#post(orderPaths.orders, input, ApiClient.#bearer(token)));
  }

  async orderAction(
    token: string,
    id: string,
    action: 'ship' | 'receive' | 'cancel',
  ): Promise<Order> {
    const path = catalogPath(orderPaths[action], { id });
    return orderSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token)));
  }

  async spending(token: string): Promise<Spending> {
    return spendingSchema.parse(await this.#get(orderPaths.spending, token));
  }

  async exchangeRate(token: string): Promise<RateView | null> {
    return currentRateSchema.parse(await this.#get(orderPaths.rate, token)).rate;
  }

  /** Sharing (012/FR-040..FR-042). */
  async sharing(token: string): Promise<SharingView> {
    return sharingViewSchema.parse(await this.#get(sharingPaths.view, token));
  }

  async shareProtocol(token: string, id: string): Promise<ProtocolLink> {
    const path = catalogPath(sharingPaths.shareProtocol, { id });
    return sharedLinkSchema.parse(await this.#post(path, {}, ApiClient.#bearer(token))).link;
  }

  async revokeProtocolLink(token: string, id: string): Promise<void> {
    const path = catalogPath(sharingPaths.revokeLink, { id });
    await this.#post(path, {}, ApiClient.#bearer(token));
  }

  async shareCalendar(token: string): Promise<CalendarToken> {
    const body = await this.#post(sharingPaths.calendar, {}, ApiClient.#bearer(token));
    return sharedCalendarSchema.parse(body).calendar;
  }

  async revokeCalendar(token: string): Promise<void> {
    await this.#post(sharingPaths.revokeCalendar, {}, ApiClient.#bearer(token));
  }

  /** The public views need no session (012/FR-040, FR-041). */
  async publicProtocolLink(token: string): Promise<PublicProtocol | null> {
    const path = catalogPath(sharingPaths.publicProtocol, { token });
    return this.#nullable(path, publicProtocolSchema);
  }

  async publicCalendarFeed(token: string): Promise<PublicCalendar | null> {
    const path = catalogPath(sharingPaths.publicCalendar, { token });
    return this.#nullable(path, publicCalendarSchema);
  }

  async #nullable<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
    try {
      return schema.parse(await this.#get(path));
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  // The access a member gives to a professional (021, delivery 3).

  async nutritionGrants(token: string): Promise<GrantView[]> {
    return grantListSchema.parse(await this.#get(professionalPaths.memberGrants, token)).grants;
  }

  /** The token is answered once, for the link of the invitation (021/FR-022). */
  async inviteProfessional(
    token: string,
    input: GrantInviteInput,
  ): Promise<{ token: string; grant: GrantView }> {
    return grantInvitationSchema.parse(
      await this.#post(professionalPaths.memberGrants, input, ApiClient.#bearer(token)),
    );
  }

  async confirmGrant(token: string, id: string): Promise<void> {
    const path = catalogPath(professionalPaths.memberGrantConfirmation, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'PUT');
  }

  async renewGrant(token: string, id: string, periodDays: GrantPeriodValue): Promise<void> {
    const path = catalogPath(professionalPaths.memberGrantPeriod, { id });
    await this.#post(path, { periodDays }, ApiClient.#bearer(token), 'PUT');
  }

  async setGrantSections(
    token: string,
    id: string,
    sections: readonly GrantSectionValue[],
  ): Promise<void> {
    const path = catalogPath(professionalPaths.memberGrantSections, { id });
    await this.#post(path, { sections }, ApiClient.#bearer(token), 'PUT');
  }

  async endGrant(token: string, id: string): Promise<void> {
    const path = catalogPath(professionalPaths.memberGrant, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
  }

  async grantReads(token: string): Promise<GrantReadView[]> {
    return grantReadListSchema.parse(await this.#get(professionalPaths.memberReads, token)).reads;
  }

  // The professional account, with a session of its own.

  async professionalSignUp(
    input: ProfessionalRegistrationInput & { email: string },
  ): Promise<void> {
    await this.#post(professionalPaths.signUp, input);
  }

  async professionalPasswordLink(email: string): Promise<void> {
    await this.#post(professionalPaths.passwordLink, { email });
  }

  async professionalSetPassword(token: string, password: string): Promise<void> {
    await this.#post(professionalPaths.password, { token, password });
  }

  async professionalSignIn(input: {
    email: string; password: string; code?: string;
  }): Promise<AdminSignInResponse> {
    return adminSignInResponseSchema.parse(await this.#post(professionalPaths.signIn, input));
  }

  async professionalEnroll(ticket: string, code: string): Promise<AdminSession> {
    return adminSessionSchema.parse(await this.#post(professionalPaths.enroll, { ticket, code }));
  }

  async professionalSignOut(token: string): Promise<void> {
    await this.#post(professionalPaths.signOut, {}, ApiClient.#bearer(token));
  }

  async professionalMe(token: string): Promise<ProfessionalMe> {
    return professionalMeSchema.parse(await this.#get(professionalPaths.me, token));
  }

  async requestProfessional(
    token: string,
    input: ProfessionalRegistrationInput,
  ): Promise<ProfessionalMe> {
    return professionalMeSchema.parse(
      await this.#post(professionalPaths.request, input, ApiClient.#bearer(token)),
    );
  }

  async correctRegistration(
    token: string,
    input: ProfessionalRegistrationInput,
  ): Promise<ProfessionalMe> {
    return professionalMeSchema.parse(
      await this.#post(professionalPaths.registration, input, ApiClient.#bearer(token), 'PUT'),
    );
  }

  async removeProfessional(token: string, password: string): Promise<void> {
    await this.#post(professionalPaths.removal, { password }, ApiClient.#bearer(token));
  }

  async acceptGrant(token: string, invitation: string): Promise<void> {
    const body = { token: invitation };
    await this.#post(professionalPaths.invitations, body, ApiClient.#bearer(token));
  }

  async grantedPeople(token: string): Promise<GrantedPersonView[]> {
    return grantedPeopleSchema.parse(await this.#get(professionalPaths.people, token)).people;
  }

  async waitingAccesses(token: string): Promise<WaitingAccessView[]> {
    return waitingAccessListSchema.parse(await this.#get(professionalPaths.pending, token)).pending;
  }

  /** Logs a meal on the patient's diary when the grant allows (033/FR-009). */
  async writeGrantedDiary(token: string, id: string, input: MealLogInput): Promise<void> {
    const path = catalogPath(professionalPaths.writeDiary, { id });
    await this.#post(path, input, ApiClient.#bearer(token), 'PUT');
  }

  async writeGrantedPlan(
    token: string,
    id: string,
    input: import('./professional').ProfessionalPlanWrite,
  ): Promise<void> {
    const path = catalogPath(professionalPaths.writePlan, { id });
    await this.#post(path, input, ApiClient.#bearer(token), 'PUT');
  }

  async writeGrantedBody(
    token: string,
    id: string,
    input: import('./professional').ProfessionalBodyWrite,
  ): Promise<void> {
    const path = catalogPath(professionalPaths.writeBody, { id });
    await this.#post(path, input, ApiClient.#bearer(token), 'PUT');
  }

  async writeGrantedRecord(
    token: string,
    id: string,
    input: import('./nutrition').DayCheckIn,
  ): Promise<void> {
    const path = catalogPath(professionalPaths.writeRecord, { id });
    await this.#post(path, input, ApiClient.#bearer(token), 'PUT');
  }

  async writeGrantedAssessment(
    token: string,
    id: string,
    input: import('./nutrition').AssessmentInput,
  ): Promise<void> {
    const path = catalogPath(professionalPaths.writeAssessment, { id });
    await this.#post(path, input, ApiClient.#bearer(token), 'PUT');
  }

  async grantedSection(
    token: string,
    id: string,
    section: GrantSectionValue,
    from?: string,
  ): Promise<GrantedSectionResponse> {
    const path = catalogPath(professionalPaths.section, { id, section });
    return grantedSectionViewSchema.parse(
      await this.#get(from === undefined ? path : `${path}?from=${from}`, token),
    );
  }

  // The support desk of professional accounts (021/FR-021).

  async adminInviteProfessional(
    token: string,
    input: {
      email: string;
      name: string;
      kind: string;
      country: string;
      authority: string;
      registration: string;
    },
  ): Promise<void> {
    await this.#post(professionalPaths.adminInvitations, input, ApiClient.#bearer(token));
  }

  async adminResendProfessionalInvitation(token: string, email: string): Promise<void> {
    await this.#post(professionalPaths.adminInvitationResend, { email }, ApiClient.#bearer(token));
  }

  async adminRevokeProfessionalInvitation(token: string, email: string): Promise<void> {
    await this.#post(professionalPaths.adminInvitationRevoke, { email }, ApiClient.#bearer(token));
  }

  async adminProfessionals(
    token: string,
    status: ProfessionalStatusValue | null,
  ): Promise<ProfessionalListingView[]> {
    const path = professionalPaths.adminProfessionals;
    return professionalListSchema.parse(
      await this.#get(status === null ? path : `${path}?status=${status}`, token),
    ).professionals;
  }

  async adminDecideProfessional(
    token: string,
    id: string,
    input: ProfessionalDecisionInput,
  ): Promise<ProfessionalListingView> {
    const path = catalogPath(professionalPaths.adminDecision, { id });
    return professionalListingSchema.parse(
      await this.#post(path, input, ApiClient.#bearer(token), 'PUT'),
    );
  }

  async adminResetProfessionalFactor(
    token: string,
    id: string,
    reason: string,
  ): Promise<ProfessionalListingView> {
    const path = catalogPath(professionalPaths.adminSecondFactor, { id });
    return professionalListingSchema.parse(
      await this.#post(path, { reason }, ApiClient.#bearer(token), 'DELETE'),
    );
  }

  #get(path: string, token?: string): Promise<unknown> {
    return this.#call(path, {
      headers: { accept: 'application/json', ...(token ? ApiClient.#bearer(token) : {}) },
    });
  }

  static #bearer(token: string): Record<string, string> {
    return { authorization: `Bearer ${token}` };
  }

  #remember(session: SessionResponse): SessionResponse {
    this.#csrfToken = session.csrfToken;
    return session;
  }

  #rememberOperator(session: AdminSession): AdminSession {
    if (session.csrfToken) this.#operatorCsrf = session.csrfToken;
    return session;
  }

  /** The backoffice marker: memory after sign-in or renewal, else the readable cookie. */
  #operatorCsrfMarker(): Record<string, string> {
    if (this.#operatorCsrf) {
      return { [csrfHeaderName]: this.#operatorCsrf };
    }
    const jar = (globalThis as { document?: { cookie?: string } }).document?.cookie ?? '';
    const found = jar.split(';').map((pair) => pair.trim().split('='))
      .find(([name]) => name === operatorCsrfCookieName);
    return found?.[1] ? { [csrfHeaderName]: decodeURIComponent(found[1]) } : {};
  }

  /**
   * The CSRF double-submit marker (XNU-42): the in-memory token from sign-in, renewal, or
   * the session probe, else the readable `__Host-xn_csrf` cookie. Empty outside a browser
   * when neither is present, so the guard never engages for a caller with no cookie jar.
   */
  #csrfMarker(): Record<string, string> {
    if (this.#csrfToken) {
      return { [csrfHeaderName]: this.#csrfToken };
    }
    const jar = (globalThis as { document?: { cookie?: string } }).document?.cookie ?? '';
    const found = jar.split(';').map((pair) => pair.trim().split('='))
      .find(([name]) => name === csrfCookieName);
    return found?.[1] ? { [csrfHeaderName]: decodeURIComponent(found[1]) } : {};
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

  /** The group's facts of one local day, newest first (001/FR-025, AC-025.1). */
  async feed(token: string, day: string): Promise<FeedView> {
    return feedSchema.parse(await this.#get(`${alertsPaths.feed}?day=${day}`, token));
  }

  /** The account's alert preference; the default reads alerts off (001/FR-047). */
  async alertPreference(token: string): Promise<AlertPreferenceView> {
    return alertPreferenceSchema.parse(await this.#get(alertsPaths.preference, token));
  }

  /** Saves the account's alert preference (AC-047.1). */
  async saveAlertPreference(
    token: string,
    input: AlertPreferenceView,
  ): Promise<AlertPreferenceView> {
    const body = await this.#post(alertsPaths.preference, input, ApiClient.#bearer(token), 'PUT');
    return alertPreferenceSchema.parse(body);
  }

  /** The VAPID public key for the PushManager subscription; null when push is off. */
  async pushKey(): Promise<string | null> {
    const body = await this.#call(alertsPaths.pushKey, { headers: { accept: 'application/json' } });
    return pushKeySchema.parse(body).publicKey;
  }

  /** The account's device registrations (002/FR-011). */
  async devices(token: string): Promise<DeviceItemView[]> {
    return deviceListSchema.parse(await this.#get(alertsPaths.devices, token)).devices;
  }

  /** Registers (or refreshes) a device push subscription (002/FR-011). */
  async registerDevice(token: string, input: RegisterDeviceInput): Promise<DeviceItemView[]> {
    const body = await this.#post(alertsPaths.devices, input, ApiClient.#bearer(token));
    return deviceListSchema.parse(body).devices;
  }

  /** Removes a device registration (002/FR-011). */
  async removeDevice(token: string, id: string): Promise<void> {
    const path = catalogPath(alertsPaths.device, { id });
    await this.#post(path, {}, ApiClient.#bearer(token), 'DELETE');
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
