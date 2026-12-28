import {
  PostgresCollateralStore, PostgresHarmControlStore, PostgresProductFactStore,
  PostgresProductProvenanceStore, PostgresRecipeReviewStore,
  PostgresStackStore,
} from '@x-nurse/adapters';
import {
  CatalogEditor, GroupProducts, ProductProvenance, RecipeReview,
} from '@x-nurse/application';
import {
  catalogPaths, harmControlPaths, recipeReviewPaths, stackPaths,
} from '@x-nurse/contracts';
import CatalogController from '../catalog-controller';
import GroupProductsController from '../group-products-controller';
import HarmControlController from '../harm-control-controller';
import PublicCatalogProjection from '../public-catalog-projection';
import RecipeReviewController from '../recipe-review-controller';
import Router, { type Route } from '../router';
import StackController from '../stack-controller';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Products, stacks, harm control, and recipe review, for the public and for the operators. */
export default class CatalogModule implements Module {
  readonly #catalog: CatalogController;

  readonly #groupProducts: GroupProductsController;

  readonly #stacks: StackController;

  readonly #harmControl: HarmControlController;

  readonly #recipes: RecipeReviewController;

  constructor(shared: SharedServices) {
    const {
      catalogStore, clock, database, gate, nameGuard, operators, ports, recommendations,
      siteRefresh,
    } = shared;
    const editor = new CatalogEditor(catalogStore, clock, ports.ids, siteRefresh, recommendations);
    this.#catalog = new CatalogController(
      editor,
      operators,
      catalogStore.publicView(),
      new PublicCatalogProjection(nameGuard),
      new ProductProvenance(
        new PostgresProductProvenanceStore(database, clock),
        catalogStore,
        clock,
      ),
    );
    // The household catalog (001/FR-006, decision 0019 item 17): group reads and compounded
    // product creation run as the customer role, scoped to the group by row-level security.
    this.#groupProducts = new GroupProductsController(
      new GroupProducts(catalogStore.groupView(), clock, ports.ids),
      gate,
    );
    this.#stacks = new StackController(
      new PostgresStackStore(database),
      nameGuard,
      operators,
      editor,
    );
    this.#harmControl = new HarmControlController(
      new PostgresHarmControlStore(database),
      operators,
      editor,
      new PostgresCollateralStore(database),
      new PostgresProductFactStore(database),
    );
    this.#recipes = new RecipeReviewController(
      new RecipeReview(new PostgresRecipeReviewStore(database), clock, ports.ids, siteRefresh),
      operators,
    );
  }

  routes(): Route[] {
    return new Router()
      .add('GET', catalogPaths.adminCategories, (request) => this.#catalog.categories(request))
      .add('POST', catalogPaths.adminCategories, (request) => this.#catalog.createCategory(request))
      .add('GET', catalogPaths.adminProducts, (request) => this.#catalog.products(request))
      .add('POST', catalogPaths.adminProducts, (request) => this.#catalog.create(request))
      .add('GET', catalogPaths.adminProduct, (request) => this.#catalog.product(request))
      .add('PUT', catalogPaths.adminProduct, (request) => this.#catalog.update(request))
      .add('POST', catalogPaths.adminPublish, (request) => this.#catalog.publish(request))
      .add('POST', catalogPaths.adminArchive, (request) => this.#catalog.archive(request))
      .add('GET', catalogPaths.adminHistory, (request) => this.#catalog.history(request))
      .add('POST', catalogPaths.adminRestore, (request) => this.#catalog.restore(request))
      .add('GET', catalogPaths.adminGroupProducts, (request) => (
        this.#catalog.groupProductsForReview(request)
      ))
      .add('POST', catalogPaths.adminReviewGroupProduct, (request) => (
        this.#catalog.reviewGroupProduct(request)
      ))
      .add('GET', catalogPaths.adminImportRuns, (request) => this.#catalog.importRuns(request))
      .add('GET', catalogPaths.adminProvenanceIssues, (request) => (
        this.#catalog.provenanceIssues(request)
      ))
      .add('GET', catalogPaths.adminProductProvenance, (request) => (
        this.#catalog.provenance(request)
      ))
      .add('POST', catalogPaths.adminProductProvenanceConfirm, (request) => (
        this.#catalog.confirmProvenance(request)
      ))
      .add('GET', catalogPaths.appProducts, (request) => this.#groupProducts.list(request))
      .add('POST', catalogPaths.appProducts, (request) => this.#groupProducts.create(request))
      .add('GET', catalogPaths.publicProducts, (request) => this.#catalog.publicProducts(request))
      .add('GET', catalogPaths.publicProduct, (request) => this.#catalog.publicProduct(request))
      .add('GET', catalogPaths.publicCategories, () => this.#catalog.publicCategories())
      .add('GET', stackPaths.publicStacks, () => this.#stacks.list())
      .add('GET', stackPaths.publicStack, (request) => this.#stacks.one(request.params?.slug ?? ''))
      .add('PUT', stackPaths.adminControl, (request) => this.#stacks.mark(request))
      .add('GET', harmControlPaths.publicContexts, () => this.#harmControl.published())
      .add('GET', harmControlPaths.publicCollaterals, () => this.#harmControl.collaterals())
      .add('GET', harmControlPaths.productFacts, (request) => (
        this.#harmControl.facts(request.params?.slug ?? '')))
      .add('GET', harmControlPaths.adminContexts, (request) => this.#harmControl.list(request))
      .add('POST', harmControlPaths.adminContexts, (request) => this.#harmControl.add(request))
      .add('GET', recipeReviewPaths.list, (request) => this.#recipes.list(request))
      .add('GET', recipeReviewPaths.one, (request) => this.#recipes.read(request))
      .add('GET', recipeReviewPaths.impact, (request) => this.#recipes.impact(request))
      .add('POST', recipeReviewPaths.decisions, (request) => this.#recipes.decide(request))
      .add('POST', recipeReviewPaths.undo, (request) => this.#recipes.undo(request))
      .add('PUT', recipeReviewPaths.preparation, (request) => this.#recipes.prepare(request))
      .add('POST', recipeReviewPaths.preparationCheck, (request) => (
        this.#recipes.checkPreparation(request)
      ))
      .routes();
  }
}
