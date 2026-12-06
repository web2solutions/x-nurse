export type KeyAxis = 'horizontal' | 'vertical';

const steps: Record<KeyAxis, Record<string, number | 'first' | 'last'>> = {
  horizontal: {
    ArrowRight: 1,
    ArrowLeft: -1,
    Home: 'first',
    End: 'last',
  },
  vertical: {
    ArrowDown: 1,
    ArrowUp: -1,
    Home: 'first',
    End: 'last',
  },
};

/** Moves a roving tabindex by arrow, Home, and End. Unknown keys stay put. */
export default class KeyCycle {
  static move(current: number, count: number, key: string, axis: KeyAxis): number | null {
    if (count <= 0) {
      return null;
    }
    const step = steps[axis][key];
    if (step === undefined) {
      return null;
    }
    if (step === 'first') {
      return 0;
    }
    if (step === 'last') {
      return count - 1;
    }
    return (current + step + count) % count;
  }
}
