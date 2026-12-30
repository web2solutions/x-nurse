import { describe, expect, it } from 'bun:test';

import LaunchSwitch from './launch-switch';
import PublicTrainingPages from './public-training-pages';
import {
  FakeExerciseStore,
  FakeLaunchStore,
  FakeProgramStore,
  fixedClock,
} from './training-fakes';
import type { ExerciseRecord, ProgramRecord } from './training-ports';

function program(overrides: Partial<ProgramRecord> = {}): ProgramRecord {
  return {
    id: '00000000-0000-4000-8000-0000000000b1',
    title: 'Starter Strength',
    sourceKey: 'source-a',
    externalId: 'ext-1',
    retiredAt: null,
    operatorEditedAt: null,
    confirmedFields: [],
    days: [{
      id: '00000000-0000-4000-8000-0000000000c1',
      label: 'Day 1',
      lines: [{
        id: '00000000-0000-4000-8000-0000000000d1',
        exerciseName: 'Squat',
        setCount: 3,
        repLow: 5,
        repHigh: 8,
        restSeconds: 180,
      }],
    }],
    ...overrides,
  };
}

function exercise(overrides: Partial<ExerciseRecord> = {}): ExerciseRecord {
  return {
    id: '00000000-0000-4000-8000-0000000000e1',
    name: 'Squat',
    normalizedName: 'squat',
    primaryMuscle: 'quadriceps',
    muscleConfirmed: false,
    conflictingMuscle: 'glutes',
    equipment: 'barbell',
    retiredAt: null,
    ...overrides,
  };
}

function useCase(programs = [program()], exercises = [exercise()]) {
  const launch = new FakeLaunchStore({ launched: false, changedAt: new Date('2026-12-01T00:00:00Z') });
  const programStore = new FakeProgramStore(programs);
  const exerciseStore = new FakeExerciseStore(exercises);
  const pages = new PublicTrainingPages(programStore, exerciseStore, launch);
  return { launch, pages };
}

describe('PublicTrainingPages (007/T-015, FR-009)', () => {
  it('sends noindex, labels a conflict, and omits the page from the sitemap while off (AC-009.1)', async () => {
    const { pages } = useCase();
    const page = await pages.exercisePage('squat');
    if (page.status !== 'ok') throw new Error('expected the page');
    expect(page.value.robots).toBe('noindex');
    expect(page.value.values).toEqual([
      { field: 'name', label: 'working', value: 'Squat' },
      { field: 'primaryMuscle', label: 'working', value: 'quadriceps' },
      { field: 'primaryMuscle', label: 'conflict', value: 'glutes' },
      { field: 'equipment', label: 'working', value: 'barbell' },
    ]);
    await expect(pages.sitemapEntries()).resolves.toEqual([]);
  });

  it('shows no source key, no raw page, and no media (AC-009.2)', async () => {
    const { pages } = useCase();
    const programPage = await pages.programPage('00000000-0000-4000-8000-0000000000b1');
    if (programPage.status !== 'ok') throw new Error('expected the page');
    expect(JSON.stringify(programPage.value)).not.toContain('source-a');
    expect(JSON.stringify(programPage.value)).not.toContain('ext-1');
    expect(JSON.stringify(programPage.value)).not.toContain('http');
    const exercisePage = await pages.exercisePage('squat');
    if (exercisePage.status !== 'ok') throw new Error('expected the page');
    expect(JSON.stringify(exercisePage.value)).not.toContain('http');
  });

  it('shows only confirmed fields when the switch is on (AC-009.3)', async () => {
    const { launch, pages } = useCase([program({ confirmedFields: ['title'] })]);
    await launch.write({ launched: true, changedAt: new Date('2026-12-07T10:00:00Z') });
    const page = await pages.programPage('00000000-0000-4000-8000-0000000000b1');
    if (page.status !== 'ok') throw new Error('expected the page');
    expect(page.value.robots).toBe('index');
    expect(page.value.values).toEqual([{ field: 'title', label: 'working', value: 'Starter Strength' }]);
    // A program with no confirmed field is not found and not listed.
    const unconfirmed = await pages.programPage('00000000-0000-4000-8000-0000000000b2');
    expect(unconfirmed).toEqual({ status: 'not_found' });
  });

  it('renders a program page as the title and the structure only (AC-009.4)', async () => {
    const { pages } = useCase();
    const page = await pages.programPage('00000000-0000-4000-8000-0000000000b1');
    if (page.status !== 'ok') throw new Error('expected the page');
    expect(page.value.robots).toBe('noindex');
    expect(page.value.values).toEqual([
      { field: 'title', label: 'working', value: 'Starter Strength' },
      { field: 'days', label: 'working', value: 'Day 1' },
    ]);
    expect(page.value.structure).toEqual([{
      label: 'Day 1',
      lines: [{
        exerciseName: 'Squat', setCount: 3, repLow: 5, repHigh: 8, restSeconds: 180,
      }],
    }]);
  });

  it('labels a missing muscle as a gap and a private exercise has no page (FR-009)', async () => {
    const custom = exercise({ primaryMuscle: null, conflictingMuscle: null });
    const { pages } = useCase([program()], [custom]);
    const page = await pages.exercisePage('squat');
    if (page.status !== 'ok') throw new Error('expected the page');
    expect(page.value.values).toContainEqual({ field: 'primaryMuscle', label: 'gap', value: null });
    await expect(pages.exercisePage('other')).resolves.toEqual({ status: 'not_found' });
  });

  it('hides a retired program or exercise, and a visitor without an account can open the pages (AC-009.6)', async () => {
    const { pages } = useCase([
      program({ retiredAt: new Date('2026-12-06T00:00:00Z') }),
    ], [exercise({ retiredAt: new Date('2026-12-06T00:00:00Z') })]);
    await expect(pages.programPage('00000000-0000-4000-8000-0000000000b1')).resolves.toEqual({ status: 'not_found' });
    await expect(pages.exercisePage('squat')).resolves.toEqual({ status: 'not_found' });
    // No member id is taken anywhere: a visitor opens the pages.
    const open = useCase();
    const page = await open.pages.programPage('00000000-0000-4000-8000-0000000000b1');
    expect(page.status).toBe('ok');
    if (page.status !== 'ok') throw new Error('expected the page');
    expect(page.value.robots).toBe('noindex');
    expect(page.value.values).toContainEqual({ field: 'title', label: 'working', value: 'Starter Strength' });
  });

  it('indexes the exercise page once launched with a confirmed muscle (FR-009)', async () => {
    const { launch, pages } = useCase(
      [program()],
      [exercise({ muscleConfirmed: true, conflictingMuscle: null })],
    );
    await launch.write({ launched: true, changedAt: new Date('2026-12-07T10:00:00Z') });
    const page = await pages.exercisePage('squat');
    expect(page).toEqual({
      status: 'ok',
      value: {
        robots: 'index',
        values: [
          { field: 'name', label: 'working', value: 'Squat' },
          { field: 'primaryMuscle', label: 'working', value: 'quadriceps' },
        ],
      },
    });
  });

  it('lists only pages with a confirmed field in the sitemap once launched (AC-009.3, AC-015.3)', async () => {
    const { launch, pages } = useCase([program({ confirmedFields: ['title', 'days'] })], [exercise({ muscleConfirmed: true })]);
    await launch.write({ launched: true, changedAt: new Date('2026-12-07T10:00:00Z') });
    const entries = await pages.sitemapEntries();
    expect(entries).toEqual([
      '/programas',
      '/programas/00000000-0000-4000-8000-0000000000b1',
      '/exercicios',
      '/exercicios/squat',
    ]);
  });

  it('lists real navigation summaries before launch without source fields (AC-015.1, AC-015.4)', async () => {
    const { pages } = useCase();
    const result = await pages.catalogs();
    expect(result).toEqual({
      robots: 'noindex',
      programs: [{ id: '00000000-0000-4000-8000-0000000000b1', title: 'Starter Strength', volume: { days: 1, sets: 3 } }],
      exercises: [{
        name: 'Squat', normalizedName: 'squat', primaryMuscle: null, equipment: 'barbell',
      }],
    });
    // Only the detail shows two disputed muscles, each with its label (AC-009.1).
    const settled = await useCase([], [exercise({ conflictingMuscle: null })]).pages.catalogs();
    expect(settled.exercises[0]?.primaryMuscle).toBe('quadriceps');
    expect(JSON.stringify(result)).not.toContain('source-a');
    expect(JSON.stringify(result)).not.toContain('ext-1');
    expect(JSON.stringify(result)).not.toContain('http');
  });

  it('omits retired records and returns honest empty catalogs (AC-015.2)', async () => {
    const retired = useCase(
      [program({ retiredAt: new Date('2026-12-06T00:00:00Z') })],
      [exercise({ retiredAt: new Date('2026-12-06T00:00:00Z') })],
    );
    await expect(retired.pages.catalogs()).resolves.toEqual({
      robots: 'noindex', programs: [], exercises: [],
    });
    const empty = useCase([], []);
    await expect(empty.pages.catalogs()).resolves.toEqual({
      robots: 'noindex', programs: [], exercises: [],
    });
    await expect(empty.pages.sitemapEntries()).resolves.toEqual([]);
  });

  it('uses the same eligibility for catalogs, details, and sitemap after launch (AC-015.3)', async () => {
    const visibleProgram = program({ confirmedFields: ['title'] });
    const hiddenProgram = program({
      id: '00000000-0000-4000-8000-0000000000b2', title: 'Unconfirmed', confirmedFields: [],
    });
    const visibleExercise = exercise({ muscleConfirmed: true });
    const additionalExercise = exercise({
      id: '00000000-0000-4000-8000-0000000000e2', name: 'Other', normalizedName: 'other', muscleConfirmed: false,
    });
    const { launch, pages } = useCase(
      [visibleProgram, hiddenProgram],
      [visibleExercise, additionalExercise],
    );
    await launch.write({ launched: true, changedAt: new Date('2026-12-07T10:00:00Z') });
    await expect(pages.catalogs()).resolves.toEqual({
      robots: 'index',
      programs: [{ id: visibleProgram.id, title: 'Starter Strength', volume: null }],
      exercises: [
        {
          name: 'Other', normalizedName: 'other', primaryMuscle: null, equipment: null,
        },
        {
          name: 'Squat', normalizedName: 'squat', primaryMuscle: 'quadriceps', equipment: null,
        },
      ],
    });
    await expect(pages.programPage(hiddenProgram.id)).resolves.toEqual({ status: 'not_found' });
    await expect(pages.exercisePage('other')).resolves.toMatchObject({ status: 'ok' });
    await expect(pages.sitemapEntries()).resolves.toEqual([
      '/programas', `/programas/${visibleProgram.id}`,
      '/exercicios', '/exercicios/other', '/exercicios/squat',
    ]);
  });
});

describe('LaunchSwitch (007/T-015, FR-009)', () => {
  const superAdmin = {
    operatorId: '00000000-0000-4000-8000-0000000000e1', roles: ['super admin'], origin: 'test',
  };

  function switchCase() {
    const launch = new FakeLaunchStore({ launched: false, changedAt: new Date('2026-12-01T00:00:00Z') });
    const audits: { operatorId: string; action: string; at: Date }[] = [];
    const verifier = {
      verify: async (operatorId: string, password: string) => operatorId === superAdmin.operatorId && password === 'right password',
    };
    const service = new LaunchSwitch(launch, verifier, fixedClock, (row) => {
      audits.push({ operatorId: row.operatorId, action: row.action, at: row.at });
      return Promise.resolve();
    });
    return { launch, audits, service };
  }

  it('refuses the change without the current password, and changes with it plus an audit (AC-009.5)', async () => {
    const { launch, audits, service } = switchCase();
    await expect(service.change(superAdmin, 'wrong password', true)).resolves.toEqual({ status: 'confirmation_failed' });
    await expect(launch.read()).resolves.toMatchObject({ launched: false });
    const changed = await service.change(superAdmin, 'right password', true);
    expect(changed).toEqual({ status: 'ok', value: { launched: true } });
    await expect(launch.read()).resolves.toMatchObject({ launched: true });
    expect(audits).toEqual([{ operatorId: superAdmin.operatorId, action: 'launch:write', at: fixedClock.now() }]);
  });

  it('refuses an operator who is not a super admin, before checking any password (AC-009.5)', async () => {
    const { launch, service } = switchCase();
    const editor = { operatorId: '00000000-0000-4000-8000-0000000000e2', roles: ['catalog editor'], origin: 'test' };
    await expect(service.change(editor, 'right password', true)).resolves.toEqual({ status: 'denied' });
    await expect(launch.read()).resolves.toMatchObject({ launched: false });
  });

  it('reads the switch, off by default (FR-009)', async () => {
    const empty = new FakeLaunchStore(null);
    const { service } = switchCase();
    await expect(service.read()).resolves.toEqual({ launched: false });
    const verifier = { verify: async () => false };
    const launchless = new LaunchSwitch(empty, verifier, fixedClock, () => Promise.resolve());
    await expect(launchless.read()).resolves.toEqual({ launched: false });
  });
});
