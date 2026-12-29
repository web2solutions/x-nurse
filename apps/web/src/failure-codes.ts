type Listener = () => void;

/**
 * The code of the last request that failed in the server (038/AC-015.1). The customer reads it on
 * the screen and gives it to the support, who finds the steps of that request in the panel.
 */
export default class FailureCodes {
  static readonly header = 'x-request-code';

  #last: string | null = null;

  readonly #listeners = new Set<Listener>();

  /** Asks as `ask` does. Only a failure of the server has a code to show, never a refusal. */
  watch<Ask extends (input: string, init?: RequestInit) => Promise<Response>>(ask: Ask) {
    return async (input: string, init?: RequestInit): Promise<Response> => {
      const answer = await ask(input, init);
      const code = answer.status >= 500 ? answer.headers.get(FailureCodes.header) : null;
      if (code !== null && /^[\w-]{8,64}$/u.test(code)) {
        this.#set(code);
      }
      return answer;
    };
  }

  readonly last = (): string | null => this.#last;

  readonly dismiss = (): void => this.#set(null);

  readonly subscribe = (listener: Listener): Listener => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  #set(code: string | null): void {
    this.#last = code;
    this.#listeners.forEach((listener) => listener());
  }
}
