export type AssumeDose = {
  id: string;
  state: 'pending' | 'taken';
  origin: 'manual' | 'automatic' | null;
  windowEnded: boolean;
  quantity: number;
};

export type AssumeOutcome = { doses: AssumeDose[]; stock: number };

export class AssumeWindowCloser {
  readonly #stock: number;

  constructor(stock: number) {
    this.#stock = stock;
  }

  /** In assume mode, each pending dose whose window ended is taken automatically once. */
  close(mode: 'manual' | 'assume', doses: readonly AssumeDose[]): AssumeOutcome {
    if (mode === 'manual') {
      return { doses: [...doses], stock: this.#stock };
    }
    return doses.reduce<AssumeOutcome>((acc, dose) => {
      if (dose.state !== 'pending' || !dose.windowEnded) {
        return { doses: [...acc.doses, dose], stock: acc.stock };
      }
      return {
        doses: [...acc.doses, { ...dose, state: 'taken', origin: 'automatic' }],
        stock: acc.stock - dose.quantity,
      };
    }, { doses: [], stock: this.#stock });
  }

  /** Only an automatically assumed dose can be undone; undo returns its quantity to stock. */
  undo(dose: AssumeDose): { dose: AssumeDose; stock: number } | { status: 'rejected' } {
    if (dose.state !== 'taken' || dose.origin !== 'automatic') {
      return { status: 'rejected' };
    }
    return {
      dose: { ...dose, state: 'pending', origin: null },
      stock: this.#stock + dose.quantity,
    };
  }
}
