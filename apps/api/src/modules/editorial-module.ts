import {
  PostgresComparisonPairStore, PostgresContentCategoryStore, PostgresEditorialStore,
  PostgresFeedbackStore, PostgresLegalDocumentStore,
} from '@x-nurse/adapters';
import {
  ComparisonPairs, ContentCategories, EditorialDesk, FeedbackDesk, LegalDocuments,
} from '@x-nurse/application';
import {
  coachPaths, contentPaths, feedbackPaths, legalPaths, pairPaths, reservedGuideSlugs,
} from '@x-nurse/contracts';
import ContentController from '../content-controller';
import EditorialController from '../editorial-controller';
import FeedbackController from '../feedback-controller';
import LegalController from '../legal-controller';
import PairsController from '../pairs-controller';
import RecommendationController from '../recommendation-controller';
import Router, { type Route } from '../router';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Published content: articles, categories, pairs, legal texts, recommendations, and feedback. */
export default class EditorialModule implements Module {
  readonly #recommendationRoutes: RecommendationController;

  readonly #feedback: FeedbackController;

  readonly #content: ContentController;

  readonly #editorial: EditorialController;

  readonly #pairs: PairsController;

  readonly #legal: LegalController;

  constructor(shared: SharedServices) {
    const {
      clock, database, gate, operators, ports, recommendations, saveAudit, siteRefresh,
    } = shared;
    this.#recommendationRoutes = new RecommendationController(recommendations, operators);
    this.#feedback = new FeedbackController(new FeedbackDesk({
      store: new PostgresFeedbackStore(database),
      ids: ports.ids,
      clock,
      saveAudit,
    }), operators, gate);
    this.#content = new ContentController(new ContentCategories({
      store: new PostgresContentCategoryStore(database),
      ids: ports.ids,
      clock,
      saveAudit,
    }), operators);
    this.#editorial = new EditorialController(new EditorialDesk({
      store: new PostgresEditorialStore(database),
      ids: ports.ids,
      clock,
      saveAudit,
      site: siteRefresh,
      reservedArticleSlugs: reservedGuideSlugs,
      recommendations,
    }), operators);
    this.#pairs = new PairsController(new ComparisonPairs({
      store: new PostgresComparisonPairStore(database),
      ids: ports.ids,
      clock,
      saveAudit,
    }), operators);
    this.#legal = new LegalController(new LegalDocuments({
      store: new PostgresLegalDocumentStore(database),
      clock,
      saveAudit,
      site: siteRefresh,
    }), operators, gate);
  }

  routes(): Route[] {
    return new Router()
      .add('GET', coachPaths.productRecommendations, (request) => (
        this.#recommendationRoutes.listProduct(request)
      ))
      .add('POST', coachPaths.productRecommendations, (request) => (
        this.#recommendationRoutes.saveProduct(request)
      ))
      .add('DELETE', coachPaths.productRecommendation, (request) => (
        this.#recommendationRoutes.removeProduct(request)
      ))
      .add('GET', coachPaths.articleRecommendations, (request) => (
        this.#recommendationRoutes.listArticle(request)
      ))
      .add('POST', coachPaths.articleRecommendations, (request) => (
        this.#recommendationRoutes.saveArticle(request)
      ))
      .add('DELETE', coachPaths.articleRecommendation, (request) => (
        this.#recommendationRoutes.removeArticle(request)
      ))
      .add('GET', coachPaths.publicProductRecommendations, (request) => (
        this.#recommendationRoutes.publicProduct(request)
      ))
      .add('GET', coachPaths.publicArticleRecommendations, (request) => (
        this.#recommendationRoutes.publicArticle(request)
      ))
      .add('POST', feedbackPaths.appFeedback, (request) => this.#feedback.send(request))
      .add('GET', feedbackPaths.adminFeedback, (request) => this.#feedback.list(request))
      .add('POST', feedbackPaths.adminFeedbackState, (request) => this.#feedback.setState(request))
      .add('POST', feedbackPaths.adminFeedbackNotes, (request) => this.#feedback.addNote(request))
      .add('GET', contentPaths.adminCategories, (request) => this.#content.categories(request))
      .add('POST', contentPaths.adminCategories, (request) => this.#content.createCategory(request))
      .add('PUT', contentPaths.adminCategory, (request) => this.#content.updateCategory(request))
      .add('DELETE', contentPaths.adminCategory, (request) => this.#content.deleteCategory(request))
      .add('GET', contentPaths.adminEntries, (request) => this.#editorial.list(request))
      .add('POST', contentPaths.adminEntries, (request) => this.#editorial.create(request))
      .add('PUT', contentPaths.adminEntry, (request) => this.#editorial.save(request))
      .add('POST', contentPaths.adminEntryPublish, (request) => this.#editorial.publish(request))
      .add('POST', contentPaths.adminEntryWithdraw, (request) => this.#editorial.withdraw(request))
      .add('GET', contentPaths.adminEntryHistory, (request) => this.#editorial.history(request))
      .add('POST', contentPaths.adminEntryRestore, (request) => this.#editorial.restore(request))
      .add('GET', contentPaths.publicEntries, (request) => this.#editorial.visible(request))
      .add('GET', pairPaths.adminPairs, (request) => this.#pairs.list(request))
      .add('POST', pairPaths.adminPairs, (request) => this.#pairs.add(request))
      .add('DELETE', pairPaths.adminPair, (request) => this.#pairs.remove(request))
      .add('GET', pairPaths.publicPairs, (request) => this.#pairs.visible(request))
      .add('GET', legalPaths.adminDocuments, (request) => this.#legal.history(request))
      .add('POST', legalPaths.adminPublish, (request) => this.#legal.publish(request))
      .add('GET', legalPaths.publicDocuments, () => this.#legal.current())
      .add('GET', legalPaths.appPending, (request) => this.#legal.pending(request))
      .add('POST', legalPaths.appAccept, (request) => this.#legal.accept(request))
      .routes();
  }
}
