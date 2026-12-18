/**
 * In-memory stores for the training use-case tests. Tests are the one place fake state is
 * allowed (AGENTS.md section 9); runtime code always uses the Postgres adapters.
 */
export { fixedClock, fixedIds } from './helpers';
export { default as FakeProgramStore } from './fake-program-store';
export { default as FakeRoutineStore } from './fake-routine-store';
export { default as FakeSessionStore } from './fake-session-store';
export { default as FakePreferencesStore } from './fake-preferences-store';
export { default as FakeAttemptStore } from './fake-attempt-store';
export { default as FakeWeightStore } from './fake-weight-store';
export { default as FakeFeedStore } from './fake-feed-store';
export { default as FakeExerciseStore } from './fake-exercise-store';
export { default as FakeLaunchStore } from './fake-launch-store';
export { default as FakeCatalogStore } from './fake-catalog-store';
