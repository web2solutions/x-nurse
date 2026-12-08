import {
  CycleEstimate,
  type CycleEstimateInput,
  type CycleEstimateResult,
} from '@x-nurse/domain';

export type StoredEstimate = {
  accountId: string;
  productId: string | null;
  lowAmountMg: string;
  lowVials: number;
  lowCostUsd: string;
  lowPriceUsed: 'primary' | 'second';
  highAmountMg: string;
  highVials: number;
  highCostUsd: string;
  highPriceUsed: 'primary' | 'second';
  notice: string;
};

export interface EstimateStore {
  save(row: StoredEstimate): Promise<void>;
}

/**
 * Runs the estimate and stores it on the member (XNU-114).
 * An omitted or refused result writes nothing and never changes the compound.
 */
export default class SaveCycleEstimate {
  readonly #store: EstimateStore;

  constructor(store: EstimateStore) {
    this.#store = store;
  }

  async run(
    accountId: string,
    input: CycleEstimateInput,
    productId: string | null,
  ): Promise<CycleEstimateResult> {
    const result = CycleEstimate.estimate(input);
    if (result.status !== 'estimated') {
      return result;
    }
    await this.#store.save({
      accountId,
      productId,
      lowAmountMg: result.value.low.amountMg,
      lowVials: result.value.low.vials,
      lowCostUsd: result.value.low.costUsd,
      lowPriceUsed: result.value.low.priceUsed,
      highAmountMg: result.value.high.amountMg,
      highVials: result.value.high.vials,
      highCostUsd: result.value.high.costUsd,
      highPriceUsed: result.value.high.priceUsed,
      notice: result.value.notice,
    });
    return result;
  }
}
