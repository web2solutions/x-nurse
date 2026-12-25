import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ImportPlan } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import ImportFoodsFromFile, {
  type FoodImportStore,
  type SnapshotFilePort,
} from './import-foods-from-file';
import InvalidSnapshotFile from './invalid-snapshot-file';
import MissingSnapshotFile from './missing-snapshot-file';

function stubFile(content: string | null): SnapshotFilePort {
  return {
    async read() {
      if (content === null) {
        throw new Error('ENOENT');
      }
      return content;
    },
  };
}

type RecordingStore = FoodImportStore & { calls: string[]; applied(): ImportPlan | null };

function recordingStore(sources: string[] = ['a']): RecordingStore {
  const state: { plan: ImportPlan | null } = { plan: null };
  const calls: string[] = [];
  return {
    calls,
    applied: () => state.plan,
    async apply(rows, build) {
      calls.push('apply');
      state.plan = build(rows, [], new Map(sources.map((source) => [source, { fiber: 2.8 }])));
      return state.plan;
    },
  };
}

const twoRows = JSON.stringify([
  {
    sourceId: 'a',
    namePt: 'Arroz branco',
    nameEn: 'White rice',
    category: 'Grãos',
    servingUnit: null,
    servingSizeGrams: null,
    nutrients: {
      calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
    },
  },
  {
    sourceId: 'b',
    namePt: 'arroz  branco',
    nameEn: 'Rice, white',
    category: 'Grãos',
    servingUnit: null,
    servingSizeGrams: null,
    nutrients: {
      calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
    },
  },
]);

function moduleGraph(entry: string): Map<string, string> {
  const seen = new Map<string, string>();
  const pending = [entry];
  while (pending.length > 0) {
    const file = pending.pop() as string;
    if (!seen.has(file)) {
      const source = readFileSync(file, 'utf8');
      seen.set(file, source);
      const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((match) => match[1] ?? '');
      imports.forEach((specifier) => {
        if (specifier.startsWith('.')) {
          pending.push(path.resolve(path.dirname(file), `${specifier}.ts`));
        }
        if (specifier.startsWith('@x-nurse/')) {
          const local = specifier.replace('@x-nurse/', '');
          pending.push(path.resolve(path.dirname(file), `../../${local}/src/index.ts`));
        }
      });
    }
  }
  return seen;
}

async function expectInvalid(content: string): Promise<void> {
  const store = recordingStore();
  const useCase = new ImportFoodsFromFile(stubFile(content), store);
  await expect(useCase.run('/data/foods.json')).rejects.toBeInstanceOf(InvalidSnapshotFile);
  expect(store.calls).toEqual([]);
}

describe('ImportFoodsFromFile (008/FR-018, T-033)', () => {
  it('AC-018.1: a missing file fails before any write', async () => {
    const store = recordingStore();
    const useCase = new ImportFoodsFromFile(stubFile(null), store);
    await expect(useCase.run('/data/foods.json')).rejects.toBeInstanceOf(MissingSnapshotFile);
    expect(store.calls).toEqual([]);
    expect(store.applied()).toBeNull();
  });

  it('an invalid file fails before any write', async () => {
    await expectInvalid('{');
    await expectInvalid('{"a":1}');
    await expectInvalid('[{"category":"Grãos","nutrients":{}}]');
    await expectInvalid('[1]');
    await expectInvalid('[{"sourceId":"a","nutrients":{}}]');
    await expectInvalid('[{"sourceId":"a","category":"Grãos"}]');
  });

  it('008/AC-011.2 never copies the only published nutrient to a namesake', async () => {
    const store = recordingStore();
    const outcome = await new ImportFoodsFromFile(stubFile(twoRows), store).run('/data/foods.json');
    expect(outcome.upserts).toBe(2);
    expect(outcome.report.nameConflicts).toHaveLength(1);
    expect(store.applied()?.upserts[0]?.working.fiber).toBe(2.8);
    expect(store.applied()?.upserts[1]?.working.fiber).toBeUndefined();
  });

  it('applies the import plan in one write, twins collapsed', async () => {
    const store = recordingStore(['a', 'b']);
    const outcome = await new ImportFoodsFromFile(stubFile(twoRows), store).run('/data/foods.json');
    expect(outcome.status).toBe('ok');
    expect(outcome.upserts).toBe(1);
    expect(outcome.report.collapsedTwins).toHaveLength(1);
    expect(store.calls).toEqual(['apply']);
    expect(store.applied()?.upserts[0]?.sourceIds).toEqual(['a', 'b']);
    // 015/FR-007: the published value reaches the new food.
    expect(store.applied()?.upserts[0]?.working.fiber).toBe(2.8);
  });

  it('AC-018.1: the whole module graph has no network client and no model SDK', () => {
    const entry = fileURLToPath(new URL('./import-foods-from-file.ts', import.meta.url));
    const graph = moduleGraph(entry);
    const files = [...graph.keys()].join('\n');
    expect(files).toContain('food-importer.ts');
    graph.forEach((source, file) => {
      expect(source, file).not.toMatch(/node:https?\b/);
      expect(source, file).not.toMatch(/\bfetch\s*\(/);
      expect(source, file).not.toMatch(/openai|anthropic|@aws-sdk|axios|undici/i);
      expect(source, file).not.toMatch(/WebSocket|XMLHttpRequest/);
    });
  });
});
