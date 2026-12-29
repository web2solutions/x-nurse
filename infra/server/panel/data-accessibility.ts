/** A self-contained DOM adapter serialized into pg-view without changing its vendor package. */
export default class DataAccessibility {
  #pending = false;

  readonly #panes = new Set<HTMLElement>();

  #mutations: MutationObserver | null = null;

  #resize: ResizeObserver | null = null;

  static attach(): void {
    const adapter = new this();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => adapter.start(), { once: true });
    } else adapter.start();
  }

  start(): void {
    if (this.#mutations) return;
    this.#mutations = new MutationObserver(() => this.#schedule());
    this.#mutations.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'role', 'aria-label', 'aria-labelledby', 'title',
        'tabindex', 'placeholder'],
    });
    if (typeof ResizeObserver === 'function') {
      this.#resize = new ResizeObserver(() => this.#schedule());
      this.#resize.observe(document.documentElement);
    } else window.addEventListener('resize', () => this.#schedule());
    this.#schedule();
  }

  #schedule(): void {
    if (this.#pending) return;
    this.#pending = true;
    requestAnimationFrame(() => { this.#pending = false; this.#apply(); });
  }

  static #named(element: HTMLElement): boolean {
    return ['aria-label', 'aria-labelledby', 'title'].some((name) => (
      element.hasAttribute(name))) || (element instanceof HTMLButtonElement
        && [...element.labels].some((label) => (label.textContent?.trim().length ?? 0) > 0));
  }

  static #column(button: HTMLButtonElement): boolean {
    let container = button.parentElement;
    for (let depth = 0; container && depth < 2; depth += 1) {
      const value = container.querySelector<HTMLInputElement>(
        'input[placeholder="Value" i],input[placeholder="Value..." i],'
        + 'input[placeholder="Value…" i],input[aria-label="Filter value" i],'
        + 'input[aria-label="Value" i]',
      );
      if (value && container.querySelector('button[role="combobox"]') === button) {
        // The filter column precedes its value field in the vendor's actual filter row.
        // eslint-disable-next-line no-bitwise
        return Boolean(button.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING);
      }
      container = container.parentElement;
    }
    return false;
  }

  #apply(): void {
    const adapter = this.constructor as typeof DataAccessibility;
    document.querySelectorAll<HTMLButtonElement>('button[role="combobox"]').forEach((button) => {
      if (!adapter.#named(button) && adapter.#column(button)) {
        button.setAttribute('aria-label', 'Filter column');
      }
    });
    const current = new Set(document.querySelectorAll<HTMLElement>('.min-h-0.flex-1.overflow-auto'));
    this.#panes.forEach((pane) => {
      if (!current.has(pane)) { this.#resize?.unobserve(pane); this.#panes.delete(pane); }
    });
    current.forEach((pane) => {
      if (!this.#panes.has(pane)) {
        this.#panes.add(pane);
        this.#resize?.observe(pane);
      }
      if (pane.scrollHeight <= pane.clientHeight && pane.scrollWidth <= pane.clientWidth) return;
      if (!pane.hasAttribute('tabindex')) pane.setAttribute('tabindex', '0');
      if (!pane.hasAttribute('role')) pane.setAttribute('role', 'region');
      if (!adapter.#named(pane)) pane.setAttribute('aria-label', 'Data grid');
    });
  }
}
