import {
  afterAll, beforeAll, describe, expect, mock, test,
} from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { UiLocaleProvider } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { SiteLocaleProvider } from './components/site-locale-provider';

function inPortuguese(view: ReactNode): ReactNode {
  return createElement(
    SiteLocaleProvider,
    { locale: 'pt', children: createElement(UiLocaleProvider, { locale: 'pt', children: view }) },
  );
}

const api = new LiveCoverageApi();

mock.module('server-only', () => ({}));

mock.module('./lib/site-request-locale', () => ({
  requestLocale: async () => 'pt' as const,
  requestPath: async () => '/pt',
}));

mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', variable: '--font', style: { fontFamily: 'font' } }),
}));

mock.module('next/navigation', () => ({
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    prefetch: () => undefined,
    back: () => undefined,
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('notFound');
  },
  redirect: () => {
    throw new Error('redirect');
  },
  permanentRedirect: () => {
    throw new Error('permanentRedirect');
  },
}));

async function paint(view: ReactNode): Promise<HTMLElement> {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(inPortuguese(await FrontEndCoverage.resolveServerTree(view)));
  });
  await FrontEndCoverage.waitUntilSettled(host, act);
  await FrontEndCoverage.interact(host, act, 16);
  return host;
}

describe('024/FR-006 public training pages against the live API', () => {
  beforeAll(async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start('catalog');
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 renders public exercise and program sheets', async () => {
    const { catalog } = await import('./lib/catalog');
    const { TrainingCatalog } = await import('./components/training-catalogs');
    const { TrainingExercisePage, TrainingProgramPage } = await import('./components/training-pages');
    const { ExerciseGuidePage, ProgramGuidePage } = await import('./components/guides/training-guide-pages');

    const exercises = await catalog.publicExerciseCatalog();
    const programs = await catalog.publicProgramCatalog();
    const exerciseHost = await paint(await TrainingCatalog({
      kind: 'exercises',
      catalog: exercises,
    }));
    expect(exerciseHost.textContent).toContain('Supino reto');
    exerciseHost.remove();

    const programHost = await paint(await TrainingCatalog({
      kind: 'programs',
      catalog: programs,
    }));
    expect(programHost.textContent).toContain('Força de cobertura');
    programHost.remove();

    const exercise = exercises.exercises.find((item) => item.normalizedName === 'supino reto');
    const program = programs.programs.find((item) => item.title === 'Força de cobertura');
    if (!exercise || !program) throw new Error('The seeded training catalog must be published.');
    const sheet = await paint(await TrainingExercisePage({ name: exercise.normalizedName }));
    expect(sheet.querySelector('h1')?.textContent).toMatch(/Supino reto/iu);
    sheet.remove();
    const programSheet = await paint(await TrainingProgramPage({ id: program.id }));
    expect(programSheet.querySelector('h1')?.textContent).toBe(program.title);
    expect(programSheet.textContent).toContain('Dia A');
    programSheet.remove();

    const exerciseGuide = await paint(await ExerciseGuidePage());
    expect(exerciseGuide.querySelector('a[href="/pt/exercises"]')).not.toBeNull();
    exerciseGuide.remove();
    const programGuide = await paint(await ProgramGuidePage());
    expect(programGuide.querySelector('a[href="/pt/programs"]')).not.toBeNull();
    programGuide.remove();
  }, 360_000);

  test('024/T-007 024/AC-006.2 distinguishes empty catalogs from missing training sheets', async () => {
    const { catalog } = await import('./lib/catalog');
    const { TrainingCatalog } = await import('./components/training-catalogs');
    const {
      TrainingProgramPage, TrainingExercisePage, programMeta, exerciseMeta,
    } = await import('./components/training-pages');
    const exercises = await catalog.publicExerciseCatalog();
    const programs = await catalog.publicProgramCatalog();
    const emptyExercises = await paint(await TrainingCatalog({
      kind: 'exercises', catalog: { ...exercises, exercises: [] },
    }));
    expect(emptyExercises.querySelector('[data-testid="empty-exercises"]')?.textContent)
      .toContain('Nenhum exercício público disponível');
    emptyExercises.remove();
    const emptyPrograms = await paint(await TrainingCatalog({
      kind: 'programs', catalog: { ...programs, programs: [] },
    }));
    expect(emptyPrograms.querySelector('[data-testid="empty-programs"]')?.textContent)
      .toContain('Nenhum programa público disponível');
    emptyPrograms.remove();
    const id = '00000000-0000-4000-8000-000000000000';
    const name = 'unknown exercise';
    expect(await exerciseMeta(name)).toEqual({});
    expect(await programMeta(id)).toEqual({});
    await expect(TrainingExercisePage({ name })).rejects.toThrow('notFound');
    await expect(TrainingProgramPage({ id })).rejects.toThrow('notFound');
  }, 60_000);
});
