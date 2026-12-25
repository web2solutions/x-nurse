type Preferences = Pick<Storage, 'getItem' | 'setItem'>;

const palettes = { blue: 'Scientific Blue', mint: 'Petrol and Mint', violet: 'Indigo and Violet' };
const modes = { dark: 'Dark', light: 'Light' };

/** 030/FR-001: the model viewer and React surfaces share one native preference control. */
export default class Appearance {
  constructor(private readonly doc: Document, private readonly storage?: Preferences) {}

  private field(key: 'palette' | 'mode', label: string, choices: Record<string, string>): HTMLLabelElement {
    const field = this.doc.createElement('label');
    field.textContent = label;
    const select = this.doc.createElement('select');
    select.setAttribute('aria-label', label);
    const name = `x-coach.appearance.${key}`;
    Object.entries(choices).forEach(([value, text]) => {
      const option = this.doc.createElement('option');
      option.value = value;
      option.textContent = text;
      select.append(option);
    });
    try {
      const saved = (this.storage ?? this.doc.defaultView?.localStorage)?.getItem(name);
      if (saved && Object.hasOwn(choices, saved)) select.value = saved;
    } catch {
      // Private browsing can block even reading the storage property.
    }
    const root = this.doc.documentElement;
    const apply = () => {
      root.dataset[key] = select.value;
      if (key === 'mode') {
        const meta = this.doc.querySelector('meta[name="theme-color"]');
        const background = this.doc.defaultView?.getComputedStyle(root).getPropertyValue('--color-background').trim();
        if (background) meta?.setAttribute('content', background);
      }
    };
    apply();
    select.onchange = () => {
      apply();
      try {
        (this.storage ?? this.doc.defaultView?.localStorage)?.setItem(name, select.value);
      } catch {
        // The live selection still applies to this document.
      }
    };
    field.append(select);
    return field;
  }

  mount(host: HTMLElement): void {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'appearance-trigger';
    button.title = 'Appearance';
    button.setAttribute('aria-label', 'Appearance');
    button.textContent = '◐';
    const panel = this.doc.createElement('div');
    panel.className = 'appearance-options';
    panel.popover = 'auto';
    panel.id = 'appearance-options';
    button.setAttribute('popovertarget', panel.id);
    panel.append(this.field('palette', 'Palette', palettes), this.field('mode', 'Appearance mode', modes));
    host.replaceChildren(button, panel);
  }
}
