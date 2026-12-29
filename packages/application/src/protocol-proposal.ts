import { BackendError, interpretInProcess, type Proposal } from '@x-nurse/domain';

/** The outside-model hook the interpreter receives; invoking it is a bug by construction. */
const noOutbound = {
  complete: (): string => {
    throw new BackendError('internal', 'model.outside', 'health content is not sent to an outside model');
  },
};

/**
 * 001/FR-026, NFR-004 (XNU-192): turns a free-text protocol description into a proposal.
 * The health text is parsed in our own process — there is no outside model — and the
 * proposal is never saved on its own; the person's confirmation is the first write.
 */
export default class ProtocolProposal {
  readonly #outbound: typeof noOutbound;

  constructor(outbound: typeof noOutbound = noOutbound) {
    this.#outbound = outbound;
  }

  propose(text: string): Proposal {
    return interpretInProcess(text, this.#outbound);
  }
}

/** The propose port the API controller depends on (hexagonal boundary, decision 0005). */
export type ProtocolProposals = { propose(text: string): Proposal };
