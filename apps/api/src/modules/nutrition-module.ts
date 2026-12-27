import { ClaudeMealReader, FirstMealReader, WorkersAiMealReader } from '@x-nurse/adapters';
import type { MealReaderPort } from '@x-nurse/application';
import { nutritionPaths, professionalPaths } from '@x-nurse/contracts';
import ApiConfig from '../api-config';
import NutritionAssessmentController from '../nutrition-assessment-controller';
import NutritionController from '../nutrition-controller';
import NutritionDayController from '../nutrition-day-controller';
import NutritionDietController from '../nutrition-diet-controller';
import NutritionEvolutionController from '../nutrition-evolution-controller';
import NutritionGrantController from '../nutrition-grant-controller';
import NutritionKitchenController from '../nutrition-kitchen-controller';
import NutritionPlanController from '../nutrition-plan-controller';
import NutritionRoutineController from '../nutrition-routine-controller';
import NutritionServices from '../nutrition-services';
import Router, { type Route } from '../router';
import type SharedServices from '../shared-services';
import type { HttpFetch } from '../shared-services';
import type Module from './module';

/** Foods, diary, plan, diets, and reminders of nutrition. */
export default class NutritionModule implements Module {
  readonly #nutrition: NutritionController;

  readonly #grants: NutritionGrantController;

  readonly #nutritionDay: NutritionDayController;

  readonly #assessment: NutritionAssessmentController;

  readonly #routine: NutritionRoutineController;

  readonly #plan: NutritionPlanController;

  readonly #evolution: NutritionEvolutionController;

  readonly #kitchen: NutritionKitchenController;

  readonly #diets: NutritionDietController;

  constructor(shared: SharedServices) {
    const {
      clock, config, database, fetchImpl, operators, readAccess, saveAudit, vault,
    } = shared;
    const nutritionServices = new NutritionServices({
      sequelize: database,
      clock,
      vault,
      mealReader: NutritionModule.#mealReader(config, fetchImpl),
    });
    // The redacted nutrition lines (008/FR-015) go to the process log as JSON.
    const nutritionLogs = {
      write: (record: Record<string, string>) => {
        process.stderr.write(`${JSON.stringify(record)}\n`);
      },
    };
    this.#nutrition = new NutritionController({
      sequelize: database,
      clock,
      services: nutritionServices,
      saveAudit,
      accountOf: readAccess,
      operators,
      logs: nutritionLogs,
    });
    this.#grants = new NutritionGrantController({
      services: nutritionServices, accountOf: readAccess,
    });
    this.#nutritionDay = new NutritionDayController({
      services: nutritionServices, accountOf: readAccess, logs: nutritionLogs,
    });
    this.#assessment = new NutritionAssessmentController({
      services: nutritionServices, accountOf: readAccess,
    });
    this.#routine = new NutritionRoutineController({
      services: nutritionServices, accountOf: readAccess,
    });
    this.#plan = new NutritionPlanController({
      services: nutritionServices, accountOf: readAccess,
    });
    this.#evolution = new NutritionEvolutionController({
      services: nutritionServices, accountOf: readAccess,
    });
    this.#kitchen = new NutritionKitchenController({
      services: nutritionServices, accountOf: readAccess,
    });
    this.#diets = new NutritionDietController({
      services: nutritionServices, accountOf: readAccess,
    });
  }

  routes(): Route[] {
    return new Router()
      .add('GET', nutritionPaths.memberFoods, (request) => this.#nutrition.foods(request))
      .add('GET', nutritionPaths.memberDay, (request) => this.#nutritionDay.day(request))
      .add('GET', nutritionPaths.memberPlan, (request) => this.#plan.week(request))
      .add('GET', nutritionPaths.memberNextMeal, (request) => this.#plan.next(request))
      .add('POST', nutritionPaths.memberPlanFills, (request) => this.#plan.fill(request))
      .add('DELETE', nutritionPaths.memberPlanFill, (request) => this.#plan.undoFill(request))
      .add('PUT', nutritionPaths.memberPlanMeals, (request) => this.#plan.setMeal(request))
      .add('POST', nutritionPaths.memberPlanCopies, (request) => this.#plan.copy(request))
      .add('PUT', nutritionPaths.memberPlanCopies, (request) => this.#plan.restore(request))
      .add('POST', nutritionPaths.memberPlanAdjustments, (request) => this.#plan.adjust(request))
      .add('PUT', nutritionPaths.memberPlanPortions, (request) => this.#plan.setPortions(request))
      .add('POST', nutritionPaths.memberPlanOutcomes, (request) => this.#plan.close(request))
      .add('DELETE', nutritionPaths.memberPlanOutcome, (request) => this.#plan.reopen(request))
      .add('PUT', nutritionPaths.memberShopping, (request) => this.#plan.tick(request))
      .add('GET', nutritionPaths.memberEvolution, (request) => this.#evolution.view(request))
      .add('POST', nutritionPaths.memberMarks, (request) => this.#evolution.addNote(request))
      .add('DELETE', nutritionPaths.memberMark, (request) => this.#evolution.removeNote(request))
      .add('POST', nutritionPaths.memberMeals, (request) => this.#nutritionDay.logMeal(request))
      .add('POST', nutritionPaths.memberDiaryCopies, (request) => this.#nutritionDay.copy(request))
      .add('GET', nutritionPaths.memberMealPhoto, (request) => (
        this.#nutritionDay.photoAccess(request)
      ))
      .add('PUT', nutritionPaths.memberMealPhoto, (request) => (
        this.#nutritionDay.acceptPhoto(request)
      ))
      .add('POST', nutritionPaths.memberMealPhotoProposals, (request) => (
        this.#nutritionDay.proposeMeal(request)
      ))
      .add('GET', professionalPaths.memberGrants, (request) => this.#grants.list(request))
      .add('POST', professionalPaths.memberGrants, (request) => this.#grants.invite(request))
      .add('DELETE', professionalPaths.memberGrant, (request) => this.#grants.end(request))
      .add('PUT', professionalPaths.memberGrantConfirmation, (request) => (
        this.#grants.confirm(request)
      ))
      .add('PUT', professionalPaths.memberGrantPeriod, (request) => this.#grants.renew(request))
      .add('PUT', professionalPaths.memberGrantSections, (request) => (
        this.#grants.setSections(request)
      ))
      .add('GET', professionalPaths.memberReads, (request) => this.#grants.reads(request))
      .add('GET', nutritionPaths.memberShelf, (request) => this.#nutritionDay.shelf(request))
      .add('POST', nutritionPaths.memberOwnFoods, (request) => (
        this.#nutritionDay.createOwnFood(request)
      ))
      .add('PUT', nutritionPaths.memberOwnFood, (request) => (
        this.#nutritionDay.updateOwnFood(request)
      ))
      .add('DELETE', nutritionPaths.memberOwnFood, (request) => (
        this.#nutritionDay.deleteOwnFood(request)
      ))
      .add('PUT', nutritionPaths.memberFavorites, (request) => (
        this.#nutritionDay.setFavorite(request)
      ))
      .add('POST', nutritionPaths.memberSavedMeals, (request) => (
        this.#nutritionDay.saveMeal(request)
      ))
      .add('PUT', nutritionPaths.memberSavedMeal, (request) => (
        this.#nutritionDay.updateSavedMeal(request)
      ))
      .add('GET', nutritionPaths.memberHomeFoods, (request) => this.#kitchen.foods(request))
      .add('PUT', nutritionPaths.memberHomeFoods, (request) => this.#kitchen.saveFoods(request))
      .add('GET', nutritionPaths.memberKitchen, (request) => this.#kitchen.dishes(request))
      .add('PUT', nutritionPaths.memberAvoided, (request) => this.#nutritionDay.setAvoided(request))
      .add('POST', nutritionPaths.memberMeasures, (request) => (
        this.#nutritionDay.addMeasure(request)
      ))
      .add('DELETE', nutritionPaths.memberMeasure, (request) => (
        this.#nutritionDay.deleteMeasure(request)
      ))
      .add('DELETE', nutritionPaths.memberSavedMeal, (request) => (
        this.#nutritionDay.deleteSavedMeal(request)
      ))
      .add('POST', nutritionPaths.memberWater, (request) => this.#nutritionDay.addWater(request))
      .add('DELETE', nutritionPaths.memberWaterEntry, (request) => (
        this.#nutritionDay.removeWater(request)
      ))
      .add('PUT', nutritionPaths.memberGoals, (request) => this.#nutritionDay.setGoals(request))
      .add('GET', nutritionPaths.memberDiary, (request) => this.#nutrition.diary(request))
      .add('POST', nutritionPaths.memberDiary, (request) => this.#nutrition.logDiary(request))
      .add('PATCH', nutritionPaths.memberDiaryEntry, (request) => (
        this.#nutrition.editDiaryEntry(request)
      ))
      .add('DELETE', nutritionPaths.memberDiaryEntry, (request) => (
        this.#nutrition.deleteDiaryEntry(request)
      ))
      .add('GET', nutritionPaths.memberSharedDiary, (request) => (
        this.#nutrition.sharedDiary(request)
      ))
      .add('GET', nutritionPaths.memberTarget, (request) => this.#nutrition.target(request))
      .add('POST', nutritionPaths.memberTargetPreview, (request) => (
        this.#nutrition.previewTarget(request)
      ))
      .add('GET', nutritionPaths.memberDiets, (request) => this.#diets.list(request))
      .add('PUT', nutritionPaths.memberDietChoice, (request) => this.#diets.saveChoice(request))
      .add('PUT', nutritionPaths.memberDietSuggestion, (request) => this.#diets.dismiss(request))
      .add('GET', nutritionPaths.memberDietDay, (request) => this.#diets.day(request))
      .add('GET', nutritionPaths.memberDiet, (request) => this.#diets.page(request))
      .add('GET', nutritionPaths.memberDietRecipes, (request) => this.#diets.recipes(request))
      .add('GET', nutritionPaths.memberDietRecipe, (request) => this.#diets.recipe(request))
      .add('POST', nutritionPaths.memberDietRecipeCopy, (request) => this.#diets.copy(request))
      .add('GET', nutritionPaths.memberDietTags, (request) => this.#diets.tags(request))
      .add('PUT', nutritionPaths.memberSavedMealDiets, (request) => this.#diets.saveTags(request))
      .add('GET', nutritionPaths.memberAssessment, (request) => this.#assessment.read(request))
      .add('PUT', nutritionPaths.memberAssessment, (request) => this.#assessment.save(request))
      .add('PUT', nutritionPaths.memberCheckIns, (request) => this.#routine.saveCheckIn(request))
      .add('GET', nutritionPaths.memberReminders, (request) => this.#routine.reminders(request))
      .add('PUT', nutritionPaths.memberReminders, (request) => this.#routine.saveReminders(request))
      .add('GET', nutritionPaths.memberSettings, (request) => this.#nutrition.settings(request))
      .add('PUT', nutritionPaths.memberSettings, (request) => (
        this.#nutrition.updateSettings(request)
      ))
      .add('GET', nutritionPaths.memberProfile, (request) => this.#nutrition.profile(request))
      .add('PUT', nutritionPaths.memberProfile, (request) => this.#nutrition.updateProfile(request))
      .add('GET', nutritionPaths.memberMeasurements, (request) => (
        this.#nutrition.measurements(request)
      ))
      .add('PUT', nutritionPaths.memberMeasurements, (request) => (
        this.#nutrition.saveMeasurement(request)
      ))
      .add('GET', nutritionPaths.memberBodyFat, (request) => this.#nutrition.bodyFat(request))
      .add('GET', nutritionPaths.memberExport, (request) => this.#nutrition.exportData(request))
      .add('DELETE', nutritionPaths.memberData, (request) => this.#nutrition.deleteData(request))
      .add('GET', nutritionPaths.adminFoods, (request) => this.#nutrition.adminFoods(request))
      .add('POST', nutritionPaths.adminFoods, (request) => this.#nutrition.adminCreateFood(request))
      .add('PUT', nutritionPaths.adminFood, (request) => this.#nutrition.adminEditFood(request))
      .add('POST', nutritionPaths.adminFoodCalories, (request) => (
        this.#nutrition.adminAcceptCalories(request)
      ))
      .add('PUT', nutritionPaths.adminFoodCatalog, (request) => (
        this.#nutrition.adminSetCatalogProduct(request)
      ))
      .add('POST', nutritionPaths.adminFoodRetire, (request) => (
        this.#nutrition.adminRetireFood(request)
      ))
      .add('GET', nutritionPaths.adminFoodProvenance, (request) => (
        this.#nutrition.adminFoodProvenance(request)
      ))
      .add('POST', nutritionPaths.adminFoodConfirm, (request) => (
        this.#nutrition.adminConfirmFood(request)
      ))
      .add('POST', nutritionPaths.adminFoodEstimates, (request) => (
        this.#nutrition.adminSubmitEstimate(request)
      ))
      .add('POST', nutritionPaths.adminFoodEstimateAccept, (request) => (
        this.#nutrition.adminAcceptEstimate(request)
      ))
      .add('GET', nutritionPaths.publicFoods, (request) => this.#nutrition.publicFoods(request))
      .add('GET', nutritionPaths.publicFood, (request) => this.#nutrition.publicFood(request))
      .add('GET', nutritionPaths.publicNutritionSitemap, () => this.#nutrition.publicSitemap())
      .routes();
  }

  /** Claude first, then the free reader (decision 0033). Null keeps the meal photo off. */
  static #mealReader(config: ApiConfig, fetchImpl: HttpFetch): MealReaderPort | null {
    const { mealReader: claude, freeMealReader: free } = config;
    const readers = [
      ...(claude === null
        ? [] : [new ClaudeMealReader(fetchImpl, claude.endpoint, claude.key)]),
      ...(free === null ? [] : [new WorkersAiMealReader(fetchImpl, free.endpoint, free.key)]),
    ];
    return readers.length === 0 ? null : new FirstMealReader(readers);
  }
}
