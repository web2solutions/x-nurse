import { describe, expect, it } from 'bun:test';

import LoadSuggestion from './load-suggestion';
import LogRedaction from './log-redaction';
import MuscleVolume from './muscle-volume';
import SetRules from './training-set';

describe('SetRules (007/FR-003)', () => {
  it('names the exercise, the kind, and the rest when they break the rules', () => {
    const valid = {
      exerciseName: 'Supino', loadKg: 60, reps: 8, kind: 'work', restSeconds: 90,
    };
    expect(SetRules.invalidFields(valid)).toEqual([]);
    expect(SetRules.invalidFields({ ...valid, exerciseName: '  ' })).toEqual(['exerciseName']);
    expect(SetRules.invalidFields({ ...valid, kind: 'cheat' })).toEqual(['kind']);
    expect(SetRules.invalidFields({ ...valid, restSeconds: -1 })).toEqual(['restSeconds']);
    expect(SetRules.invalidFields({ ...valid, restSeconds: 86401 })).toEqual(['restSeconds']);
  });
});

describe('LoadSuggestion (007/FR-005)', () => {
  it('suggests nothing without work sets', () => {
    expect(LoadSuggestion.suggest([], 8, 2.5)).toBeNull();
  });
});

describe('MuscleVolume (007/FR-004)', () => {
  it('sorts the muscles alphabetically', () => {
    const volume = MuscleVolume.byMuscle([{
      status: 'completed',
      completedAt: new Date('2026-12-07T10:00:00Z'),
      sets: [
        {
          exerciseName: 'Supino', primaryMuscle: 'peito', loadKg: 60, reps: 8, kind: 'work',
        },
        {
          exerciseName: 'Remada', primaryMuscle: 'costas', loadKg: 50, reps: 8, kind: 'work',
        },
      ],
    }]);
    expect(volume).toEqual([
      { muscle: 'costas', workSets: 1 },
      { muscle: 'peito', workSets: 1 },
    ]);
  });
});

describe('LogRedaction (007/NFR-002)', () => {
  it('redacts sensitive keys inside arrays of objects', () => {
    const redacted = new LogRedaction().redact({
      action: 'training:set',
      sets: [{ exercise: 'Supino', loadKg: 60 }, { exercise: 'Remada', reps: 8 }],
    });
    expect(redacted).toEqual({
      action: 'training:set',
      sets: [{ exercise: 'Supino' }, { exercise: 'Remada' }],
    });
  });
});
