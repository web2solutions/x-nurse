import type { Snapshot } from '../metrics.ts';
import {
  fields, pausable, problemOf, type NginxSettings, type SiteKey,
} from '../nginx-settings.ts';
import type { SiteView } from '../views.ts';
import { formatBytes } from './charts.ts';
import {
  at, decimal, newChip, newRow, setChip, setRows, setText, whole,
} from './screen.ts';

const day = 24 * 60 * 60_000;
const routes: Readonly<Record<SiteKey, string>> = {
  site: 'Páginas públicas: serviço "site" do PM2 (127.0.0.1:3100). O aplicativo em /app: arquivos da versão em uso.',
  api: 'Serviço "api" do PM2 (127.0.0.1:8788).',
  office: 'Arquivos da versão em uso. Não passa pelo PM2.',
  panel: 'Este painel (127.0.0.1:8090), fora do PM2.',
};

function newField(key: string, defaults: NginxSettings): HTMLElement {
  const {
    label, unit, least, most,
  } = fields.find((each) => each.key === key)!;
  const line = document.createElement('div');
  const name = document.createElement('label');
  const input = document.createElement('input');
  const note = document.createElement('p');
  Object.assign(name, { htmlFor: key, textContent: unit === '' ? label : `${label} (${unit})` });
  Object.assign(input, {
    id: key, type: 'number', min: String(least), max: String(most), step: '1', required: true,
  });
  Object.assign(note, {
    id: `${key}-note`, className: 'subtle', textContent: `De ${least} a ${most}. Padrão: ${defaults[key]}.`,
  });
  input.setAttribute('aria-describedby', note.id);
  line.append(name, input, note);
  return line;
}

/** The screen of nginx (AC-017.8, AC-017.9). The form keeps what is typed until it is saved. */
export default class NginxScreen {
  #built = false;

  #touched = false;

  #defaults: NginxSettings = {};

  show({ nginx, services, at: now }: Snapshot): void {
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
    if (!this.#built) {
      this.#build(nginx.sites);
    }
    if (!this.#touched) {
      NginxScreen.#fill({ ...nginx.defaults, ...nginx.settings });
    }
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
    this.#touched = true;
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
      const grid = document.createElement('div');
      group.className = 'card';
      legend.textContent = title;
      Object.assign(note, { className: 'subtle', textContent: words });
      grid.className = 'fields';
      grid.append(...fields.filter((each) => each.key.startsWith(`${key}.`))
        .map((each) => newField(each.key, this.#defaults)));
      group.append(legend, note);
      if ((pausable as readonly string[]).includes(key)) {
        const label = document.createElement('label');
        const box = Object.assign(document.createElement('input'), {
          type: 'checkbox', id: `${key}.maintenance`,
        });
        label.className = 'check';
        label.append(box, 'Mostrar página de manutenção');
        group.append(label);
      }
      group.append(grid);
      return group;
    }));
    at('nginx-form').addEventListener('input', () => { this.#touched = true; });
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
