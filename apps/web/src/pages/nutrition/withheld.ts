/**
 * The own foods that left the screen before the server deletes them, or whose creation was
 * undone (029/FR-005). Every screen that shows the shelf reads it, so a food that is on its way
 * out is nowhere. An id is never used again, so one that is gone for good may stay here.
 */
class Withheld {
  #ids: ReadonlySet<string> = new Set();

  readonly #listeners = new Set<() => void>();

  readonly snapshot = (): ReadonlySet<string> => this.#ids;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  add(id: string): void {
    this.#change(new Set([...this.#ids, id]));
  }

  remove(id: string): void {
    this.#change(new Set([...this.#ids].filter((one) => one !== id)));
  }

  #change(ids: ReadonlySet<string>): void {
    this.#ids = ids;
    this.#listeners.forEach((listener) => listener());
  }
}

export default Withheld;

export const withheldFoods = new Withheld();
