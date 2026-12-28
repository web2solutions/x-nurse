import {
  catalogPaths, coachPaths, contentPaths, harmControlPaths, legalPaths, nutritionPaths, pairPaths,
  recipeReviewPaths, stackPaths, trainingPaths, type ContentGroup,
} from '@x-nurse/contracts';

export type ContentWrite = {
  readonly method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly groups: readonly ContentGroup[];
};

const write = (
  method: ContentWrite['method'],
  path: string,
  ...groups: ContentGroup[]
): ContentWrite => ({ method, path, groups });

/**
 * The routes that write public content, and what each one changes (039/FR-007). After a success
 * the event of each group fires. A write of a draft is here too when a published item can be
 * edited in place.
 */
export const contentWrites: readonly ContentWrite[] = [
  write('POST', catalogPaths.adminCategories, 'catalog'),
  write('PUT', catalogPaths.adminProduct, 'catalog'),
  write('POST', catalogPaths.adminReviewGroupProduct, 'catalog'),
  write('POST', catalogPaths.adminProductProvenanceConfirm, 'catalog'),
  write('PUT', stackPaths.adminControl, 'stacks'),
  write('POST', harmControlPaths.adminContexts, 'harm'),
  write('POST', pairPaths.adminPairs, 'pairs'),
  write('DELETE', pairPaths.adminPair, 'pairs'),
  write('POST', contentPaths.adminCategories, 'catalog'),
  write('PUT', contentPaths.adminCategory, 'catalog'),
  write('DELETE', contentPaths.adminCategory, 'catalog'),
  write('POST', coachPaths.citations, 'recommendations'),
  write('POST', coachPaths.productRecommendations, 'recommendations'),
  write('DELETE', coachPaths.productRecommendation, 'recommendations'),
  write('POST', coachPaths.articleRecommendations, 'recommendations'),
  write('DELETE', coachPaths.articleRecommendation, 'recommendations'),
  write('POST', coachPaths.adminExerciseVideo, 'training'),
  write('PUT', trainingPaths.adminProgram, 'training'),
  write('POST', trainingPaths.adminProgramRetire, 'training'),
  write('POST', trainingPaths.adminProgramConfirm, 'training'),
  write('PUT', trainingPaths.adminExercise, 'training'),
  write('POST', trainingPaths.adminExerciseRetire, 'training'),
  // The launch opens the foods too (008/FR-014).
  write('PUT', trainingPaths.adminLaunch, 'training', 'nutrition'),
  write('POST', nutritionPaths.adminFoods, 'nutrition'),
  write('PUT', nutritionPaths.adminFood, 'nutrition'),
  write('POST', nutritionPaths.adminFoodCalories, 'nutrition'),
  write('PUT', nutritionPaths.adminFoodCatalog, 'nutrition'),
  write('POST', nutritionPaths.adminFoodRetire, 'nutrition'),
  write('POST', nutritionPaths.adminFoodConfirm, 'nutrition'),
  write('POST', nutritionPaths.adminFoodEstimates, 'nutrition'),
  write('POST', nutritionPaths.adminFoodEstimateAccept, 'nutrition'),
];

/** These fire the event in their own use case, because their answer shows its result. */
export const selfConfirmedWrites: readonly string[] = [
  `POST ${catalogPaths.adminPublish}`,
  `POST ${catalogPaths.adminArchive}`,
  `POST ${catalogPaths.adminRestore}`,
  `POST ${contentPaths.adminEntryPublish}`,
  `POST ${contentPaths.adminEntryWithdraw}`,
  `POST ${contentPaths.adminEntryRestore}`,
  `POST ${legalPaths.adminPublish}`,
  `POST ${recipeReviewPaths.decisions}`,
  `POST ${recipeReviewPaths.undo}`,
  `PUT ${recipeReviewPaths.preparation}`,
  `POST ${recipeReviewPaths.preparationCheck}`,
];

/** These write a draft, which the public reads never show: the publication fires the event. */
export const draftWrites: readonly string[] = [
  `POST ${catalogPaths.adminProducts}`,
  `POST ${contentPaths.adminEntries}`,
  `PUT ${contentPaths.adminEntry}`,
];
