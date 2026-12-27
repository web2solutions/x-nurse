import { adviceOf, nginxProblems } from '../advice.ts';
import type { Snapshot } from '../metrics.ts';
import {
  fields, pausable, problemOf, topics, type NginxSettings, type SiteKey,
} from '../nginx-settings.ts';
import type { NginxView, SiteView } from '../views.ts';
import { formatBytes } from './charts.ts';
import {
  at, decimal, newChip, newRow, setChip, setRows, setText, showVerdict, whole,
} from './screen.ts';

const day = 24 * 60 * 60_000;
const routes: Readonly<Record<SiteKey, string>> = {
  site: 'Páginas públicas: serviço "site" do PM2 (127.0.0.1:3100). O aplicativo em /app: arquivos da versão em uso.',
  api: 'Serviço "api" do PM2 (127.0.0.1:8788).',
  office: 'Arquivos da versão em uso. Não passa pelo PM2.',
  panel: 'Este painel (127.0.0.1:8090), fora do PM2.',
};

const titleOf = ({ label, unit }: { label: string; unit: string }) => (
  unit === '' ? label : `${label} (${unit})`);

/** A field that says what it does, what this server measured, and the value to use. */
function newField(key: string, defaults: NginxSettings, use: () => void): HTMLElement {
  const field = fields.find((each) => each.key === key)!;
  const line = document.createElement('div');
  const paragraph = (id: string, textContent = '') => Object.assign(
    document.createElement('p'),
    { id: `${key}-${id}`, className: 'subtle', textContent },
  );
  const name = Object.assign(document.createElement('label'), {
    htmlFor: key, textContent: titleOf(field),
  });
  const input = Object.assign(document.createElement('input'), {
    id: key,
    type: 'number',
    min: String(field.least),
    max: String(field.most),
    step: '1',
    required: true,
  });
  const does = paragraph('does', field.does);
  const measured = paragraph('use');
  const range = paragraph('note', `De ${field.least} a ${field.most}. Padrão: ${defaults[key]}.`);
  const button = Object.assign(document.createElement('button'), {
    id: `${key}-suggest`, type: 'button', hidden: true,
  });
  button.addEventListener('click', () => {
    input.value = button.value;
    use();
    input.focus();
  });
  measured.classList.add('measured');
  input.setAttribute('aria-describedby', [does, measured, range].map(({ id }) => id).join(' '));
  line.className = 'field';
  line.append(name, does, input, measured, button, range);
  return line;
}

/** The screen of nginx (AC-017.8, AC-017.9). The form keeps what is typed until it is saved. */
export default class NginxScreen {
  #built = false;

  #touched = false;

  #defaults: NginxSettings = {};

  #inUse: NginxSettings = {};

  readonly #onChange: () => void;

  constructor(onChange: () => void) {
    this.#onChange = onChange;
  }

  show(snapshot: Snapshot): void {
    const { nginx, services, at: now } = snapshot;
    showVerdict(
      'nginx-verdict',
      nginxProblems(snapshot),
      'Em 15 minutos nenhum serviço falhou e nenhum limite atrapalhou um visitante. Os valores abaixo estão bons.',
    );
    const up = services.nginx === 'active';
    const wrong = up && nginx.status === null;
    setChip(at('nginx-state'), wrong ? 'Não responde' : (up && 'No ar') || 'Parado', up && !wrong ? 'good' : 'bad');
    const { status } = nginx;
    setText('nginx-active', status === null ? '—' : whole(status.active));
    setText('nginx-parts', status === null ? '—'
      : `${status.reading} lendo, ${status.writing} respondendo, ${status.waiting} paradas`);
    setText('nginx-rate', nginx.requestsPerSecond === null ? 'Medindo'
      : `${decimal(nginx.requestsPerSecond)} por s`);
    setRows(at('nginx-traffic'), nginx.sites.map((site) => {
      const { traffic } = site;
      return newRow([
        site.name, NginxScreen.#chipOf(site, nginx.settings, now), whole(traffic.requests),
        whole(traffic.refused), whole(traffic.limited), whole(traffic.failed),
        `${whole(traffic.averageMs)} ms`, `${whole(traffic.slowestMs)} ms`, formatBytes(traffic.bytes),
        site.certificateEnds === null ? 'não emitido'
          : `${Math.floor((site.certificateEnds - now) / day)} dias`,
      ]);
    }));
    this.#defaults = nginx.defaults;
    this.#inUse = { ...nginx.defaults, ...nginx.settings };
    if (!this.#built) {
      this.#build(nginx.sites);
    }
    if (!this.#touched) {
      NginxScreen.#fill(this.#inUse);
    }
    NginxScreen.#advise(nginx);
    this.#mark();
  }

  /** What is changed and not saved, in words: the field, the value in use, and the new one. */
  changes(): string[] {
    if (!this.#built) {
      return [];
    }
    return [
      ...fields.filter(({ key }) => (
        at<HTMLInputElement>(key).valueAsNumber !== this.#inUse[key])).map((field) => {
        const site = topics.some(([, keys]) => keys.includes(field.key)) ? ''
          : `${at(field.key).closest('fieldset')!.querySelector('legend')!.textContent}, `;
        return `${site}${titleOf(field)}: de ${this.#inUse[field.key]} para ${at<HTMLInputElement>(field.key).value || 'vazio'}`;
      }),
      ...pausable.filter((name) => (
        at<HTMLInputElement>(`${name}.maintenance`).checked !== this.#inUse[`${name}.maintenance`]))
        .map((name) => `${at(`${name}.maintenance`).closest('fieldset')!.querySelector('legend')!.textContent}: ${
          this.#inUse[`${name}.maintenance`] === true ? 'voltar a atender' : 'mostrar a página de manutenção'}`),
    ];
  }

  /** The values that differ from the ones of the repository, or null when one is wrong. */
  values(): NginxSettings | null {
    const form = at<HTMLFormElement>('nginx-form');
    if (!form.reportValidity()) {
      return null;
    }
    const all = Object.fromEntries([
      ...fields.map(({ key }) => [key, at<HTMLInputElement>(key).valueAsNumber]),
      ...pausable.map((name) => [
        `${name}.maintenance`, at<HTMLInputElement>(`${name}.maintenance`).checked]),
    ]) as NginxSettings;
    const chosen = Object.fromEntries(Object.entries(all)
      .filter(([key, value]) => value !== this.#defaults[key]));
    return problemOf(chosen) === null ? chosen : null;
  }

  reset(): void {
    NginxScreen.#fill(this.#defaults);
    this.#change();
  }

  #change(): void {
    this.#touched = true;
    this.#mark();
    this.#onChange();
  }

  /** A changed field stands out, and the button says how many there are. */
  #mark(): void {
    fields.forEach(({ key }) => {
      const input = at<HTMLInputElement>(key);
      input.toggleAttribute('data-changed', input.valueAsNumber !== this.#inUse[key]);
    });
    const count = this.changes().length;
    setText('nginx-save', (count === 0 && 'Nada mudou')
      || (count === 1 ? 'Salvar 1 mudança' : `Salvar ${count} mudanças`));
  }

  static #advise(nginx: NginxView): void {
    const inUse = { ...nginx.defaults, ...nginx.settings };
    fields.forEach(({ key }) => {
      const { use, suggest, why } = adviceOf(key, Number(inUse[key]), nginx);
      setText(`${key}-use`, [use, why].filter(Boolean).join(' '));
      const button = at<HTMLButtonElement>(`${key}-suggest`);
      button.hidden = suggest === null || at<HTMLInputElement>(key).value === String(suggest);
      button.value = String(suggest);
      setText(button.id, `Usar ${suggest}`);
    });
  }

  /** After a save the form follows the server again. */
  saved(): void {
    this.#touched = false;
  }

  #build(sites: readonly SiteView[]): void {
    this.#built = true;
    const groups = [{ key: 'general', title: 'Geral do servidor', words: 'Vale para todos os endereços.' },
      ...sites.filter(({ key }) => key !== 'panel')
        .map(({ key, name }) => ({ key, title: name, words: routes[key] }))];
    at('nginx-groups').replaceChildren(...groups.map(({ key, title, words }) => {
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      const note = document.createElement('p');
      group.className = 'card';
      legend.textContent = title;
      Object.assign(note, { className: 'subtle', textContent: words });
      group.append(legend, note);
      if ((pausable as readonly string[]).includes(key)) {
        const label = document.createElement('label');
        const box = Object.assign(document.createElement('input'), {
          type: 'checkbox', id: `${key}.maintenance`,
        });
        label.className = 'check';
        label.append(box, 'Mostrar página de manutenção');
        group.append(label, Object.assign(document.createElement('p'), {
          className: 'subtle',
          textContent: 'O visitante lê "Voltamos em instantes". Nada é apagado, e este painel continua aberto.',
        }));
      }
      const parts = key === 'general' ? topics
        : [['', fields.filter((each) => each.key.startsWith(`${key}.`)).map((each) => each.key)] as const];
      parts.forEach(([topic, keys]) => {
        const grid = document.createElement('div');
        grid.className = 'fields';
        grid.append(...keys.map((each) => newField(each, this.#defaults, () => this.#change())));
        if (topic !== '') {
          group.append(Object.assign(document.createElement('h3'), { textContent: topic }));
        }
        group.append(grid);
      });
      return group;
    }));
    at('nginx-form').addEventListener('input', () => this.#change());
  }

  static #fill(values: NginxSettings): void {
    fields.forEach(({ key }) => { at<HTMLInputElement>(key).value = String(values[key]); });
    pausable.forEach((name) => {
      at<HTMLInputElement>(`${name}.maintenance`).checked = values[`${name}.maintenance`] === true;
    });
  }

  static #chipOf(
    { key, published, certificateEnds }: SiteView,
    settings: NginxSettings,
    now: number,
  ): HTMLElement {
    if (!published) {
      return newChip('Não publicado', 'warn');
    }
    if (settings[`${key}.maintenance`] === true) {
      return newChip('Manutenção', 'warn');
    }
    return certificateEnds !== null && certificateEnds - now < 14 * day
      ? newChip('Certificado acabando', 'bad') : newChip('Publicado', 'good');
  }
}
