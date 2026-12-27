import type { ActionName } from '../actions.ts';
import { serverProblems } from '../advice.ts';
import type { ProcessView, Snapshot } from '../metrics.ts';
import type { Ask, Told } from '../views.ts';
import {
  drawCores, drawLine, drawRing, formatBytes, formatTime,
} from './charts.ts';
import showDatabase from './database.ts';
import { showDeploy } from './deploy.ts';
import ExplorerScreen from './explorer.ts';
import showLoad from './load.ts';
import NginxScreen from './nginx.ts';
import { showOverview } from './overview.ts';
import {
  at, newChip, newRow, setChip, setRows, showVerdict, type Asked,
} from './screen.ts';

type Message =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'unavailable' }
  | { type: 'configuration'; files: { name: string; text: string }[] }
  | { type: 'explored'; id: number; told: Told }
  | { type: 'result'; action: ActionName; ok: boolean; message: string };

const kept = 90;
const states: Readonly<Record<string, readonly [string, string]>> = {
  active: ['No ar', 'good'],
  online: ['No ar', 'good'],
  activating: ['Iniciando', 'warn'],
  launching: ['Iniciando', 'warn'],
  deactivating: ['Parando', 'warn'],
  stopping: ['Parando', 'warn'],
  inactive: ['Parado', 'bad'],
  stopped: ['Parado', 'bad'],
  failed: ['Com falha', 'bad'],
  errored: ['Com falha', 'bad'],
};
const done: Readonly<Record<ActionName, string>> = {
  'reload-api': 'API reiniciada, sem derrubar conexões.',
  'reload-site': 'Site reiniciado, sem derrubar conexões.',
  'stop-api': 'API parada.',
  'stop-site': 'Site parado.',
  'start-api': 'API iniciada.',
  'start-site': 'Site iniciado.',
  release: 'Deploy iniciado. Acompanhe os passos abaixo.',
  return: 'A versão anterior está em uso.',
  'update-on': 'Deploy automático ligado.',
  'update-off': 'Deploy automático pausado.',
  'nginx-reload': 'nginx recarregado, sem derrubar conexões.',
  'nginx-settings': 'Valores do nginx salvos e em uso.',
  backup: 'Cópia do banco feita.',
  'load-stop': 'Teste de carga parado.',
  'queries-reset': 'A medição das consultas começou de novo.',
};
const guarded: Partial<Record<ActionName, readonly [string, string, string]>> = {
  'stop-api': [
    'Parar a API?',
    'Ninguém entra na conta nem salva dados até você iniciar de novo. '
      + 'Um deploy ou reinício do servidor também a inicia.',
    'Parar a API',
  ],
  'stop-site': [
    'Parar o site?',
    'As páginas públicas saem do ar até você iniciar de novo. '
      + 'Um deploy ou reinício do servidor também o inicia.',
    'Parar o site',
  ],
  release: [
    'Instalar a versão mais nova?',
    'Ela entra agora, também se o deploy automático estiver pausado ou se ela já falhou. '
      + 'Se usar outro Bun, o produto para por alguns segundos.',
    'Instalar agora',
  ],
  'nginx-settings': [
    'Salvar os valores do nginx?',
    'O servidor testa antes de usar. Se o nginx recusar, os valores anteriores voltam sozinhos. '
      + 'Um endereço em manutenção para de atender visitantes.',
    'Salvar',
  ],
  return: [
    'Voltar à versão anterior?',
    'A versão atual não volta sozinha. Os dados do banco não mudam. '
      + 'Se a versão usar outro Bun, o produto para por alguns segundos.',
    'Voltar',
  ],
};

const percentOf = (used: number, total: number) => (total === 0 ? 0 : (used / total) * 100);
const views = ['geral', 'servidor', 'deploy', 'postgresql', 'dados', 'nginx', 'carga'];

/** The screen of the panel (035/FR-017). It shows what arrives, and sends action names. */
class Screen {
  readonly #lines = { cpu: [] as number[], memory: [] as number[], disk: [] as number[] };

  readonly #buttons = [...document.querySelectorAll<HTMLButtonElement>('button[data-action]')];

  #socket: WebSocket | null = null;

  #snapshot: Snapshot | null = null;

  #waiting = false;

  #active = false;

  readonly #nginx = new NginxScreen(() => { this.#refresh(); });

  readonly #questions: Map<number, (told: Told) => void> = new Map();

  #question = 0;

  readonly #explorer = new ExplorerScreen((ask) => this.#explore(ask));

  /** One question about the data, and its answer. */
  #explore(ask: Ask): Promise<Told> {
    this.#question += 1;
    const id = this.#question;
    return new Promise((resolve) => {
      if (this.#send({ type: 'explore', id, ask })) {
        this.#questions.set(id, resolve);
      } else {
        resolve({ ok: false, message: 'Sem conexão. Espere o painel voltar e tente de novo.' });
      }
    });
  }

  start(): void {
    window.addEventListener('hashchange', () => { this.#turn(); });
    this.#turn();
    at('nginx-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const settings = this.#nginx.values();
      if (settings) {
        this.#choose({ action: 'nginx-settings', settings });
      }
    });
    at('nginx-defaults').addEventListener('click', () => { this.#nginx.reset(); });
    at('nginx-files').addEventListener('toggle', () => {
      if (at<HTMLDetailsElement>('nginx-files').open) {
        this.#send({ type: 'configuration' });
      }
    });
    this.#buttons.forEach((button) => button.addEventListener('click', () => {
      if (button.type === 'button') {
        this.#choose({ action: button.dataset.action as ActionName });
      }
    }));
    ['pointerdown', 'keydown'].forEach((name) => document.addEventListener(name, () => {
      this.#active = true;
    }));
    // Not a submit button: Enter would press it, because it comes first.
    at('confirm-cancel').addEventListener('click', () => {
      at<HTMLDialogElement>('confirm').close('cancel');
    });
    // The session ends when nobody uses the page, also with the page open.
    setInterval(() => {
      this.#send({ type: this.#active ? 'active' : 'alive' });
      this.#active = false;
    }, 30_000);
    this.#connect();
  }

  /** One page with seven screens, so that all follow the same stream. */
  #turn(): void {
    const found = window.location.hash.slice(1);
    const view = views.includes(found) ? found : views[0]!;
    views.forEach((name) => { at(`tela-${name}`).hidden = name !== view; });
    document.querySelectorAll('nav a').forEach((link) => {
      if (link.getAttribute('href') === `#${view}`) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
    if (view === 'dados') {
      this.#explorer.open();
    }
    // A drawing has no size while its screen is hidden.
    if (this.#snapshot) {
      this.#show(this.#snapshot);
    }
  }

  #connect(): void {
    const socket = new WebSocket(`${window.location.origin.replace('http', 'ws')}/vivo`);
    this.#socket = socket;
    socket.addEventListener('open', () => {
      setChip(at('stream'), 'Ao vivo', 'good');
      if (!at('tela-dados').hidden) {
        this.#explorer.open();
      }
    });
    socket.addEventListener('message', ({ data }) => this.#receive(JSON.parse(String(data)) as Message));
    socket.addEventListener('close', ({ code }) => {
      setChip(at('stream'), 'Sem conexão', 'bad');
      this.#questions.forEach((tell) => tell({
        ok: false, message: 'A conexão caiu antes da resposta. Tente de novo.',
      }));
      this.#questions.clear();
      if (this.#waiting) {
        this.#waiting = false;
        Screen.#notice('A conexão caiu antes da resposta. Confira o estado antes de repetir.', 'bad');
      }
      this.#refresh();
      if (code === 4401) {
        window.location.reload();
      } else {
        setTimeout(() => { this.#again(); }, 2000);
      }
    });
  }

  // A refused stream says nothing about why, so the page itself tells whether the session ended.
  async #again(): Promise<void> {
    const page = await fetch('/', { headers: { accept: 'text/html' } }).catch(() => null);
    if (page?.ok && !(await page.text()).includes('id="stream"')) {
      window.location.reload();
      return;
    }
    this.#connect();
  }

  #send(message: object): boolean {
    if (this.#socket?.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.#socket.send(JSON.stringify(message));
    return true;
  }

  #receive(message: Message): void {
    if (message.type === 'snapshot') {
      this.#snapshot = message.snapshot;
      setChip(at('stream'), 'Ao vivo', 'good');
      this.#show(message.snapshot);
    } else if (message.type === 'unavailable') {
      setChip(at('stream'), 'Servidor não responde', 'bad');
    } else if (message.type === 'configuration') {
      Screen.#files(message.files);
    } else if (message.type === 'explored') {
      this.#questions.get(message.id)?.(message.told);
      this.#questions.delete(message.id);
    } else {
      this.#waiting = false;
      if (message.action === 'nginx-settings' && message.ok) {
        this.#nginx.saved();
      }
      Screen.#notice(message.ok ? done[message.action] : message.message, message.ok ? 'good' : 'bad');
    }
    this.#refresh();
  }

  #choose(asked: Asked): void {
    const words = guarded[asked.action];
    if (!words) {
      this.#ask(asked);
      return;
    }
    const dialog = at<HTMLDialogElement>('confirm');
    const code = at<HTMLInputElement>('confirm-code');
    [at('confirm-title').textContent, at('confirm-text').textContent] = words;
    [, , at('confirm-go').textContent] = words;
    // The owner confirms the values themselves, and not a general question.
    at('confirm-changes').replaceChildren(...(asked.action === 'nginx-settings'
      ? this.#nginx.changes() : []).map((text) => Object.assign(document.createElement('li'), {
      textContent: text,
    })));
    code.value = '';
    dialog.returnValue = 'cancel';
    dialog.onclose = () => {
      if (dialog.returnValue === 'go') {
        this.#ask(asked, code.value);
      }
    };
    dialog.showModal();
    code.focus();
  }

  #ask({ action, settings }: Asked, code?: string): void {
    this.#waiting = this.#send({
      type: 'action', action, code, settings,
    });
    Screen.#notice(this.#waiting ? 'Em andamento. Pode levar um minuto.'
      : 'Sem conexão: nada foi enviado.', this.#waiting ? 'warn' : 'bad');
    this.#refresh();
  }

  #refresh(): void {
    const { services = {}, release = null } = this.#snapshot ?? {};
    const online = this.#socket?.readyState === WebSocket.OPEN && this.#snapshot !== null;
    this.#buttons.forEach((button) => {
      const [verb, name = ''] = (button.dataset.action ?? '').split('-');
      const up = services[name] === 'active';
      const useless = ((verb === 'reload' || verb === 'stop') && !up)
        || (verb === 'start' && (up || release?.current === null))
        || (button.dataset.action === 'nginx-settings' && this.#nginx.changes().length === 0)
        || (button.dataset.action === 'load-stop' && !this.#snapshot?.load.now)
        || (button.dataset.action === 'return' && release?.former === null)
        || (button.dataset.action === 'release'
          && (release?.running !== null || release.newest?.state === 'current'));
      Object.assign(button, { disabled: !online || this.#waiting || useless });
    });
  }

  #show(snapshot: Snapshot): void {
    showOverview(snapshot);
    showDeploy(snapshot);
    showDatabase(snapshot);
    showLoad(snapshot);
    this.#nginx.show(snapshot);
    showVerdict(
      'server-verdict',
      serverProblems(snapshot),
      'Há folga de processador, memória e disco, e todos os processos estão no ar.',
    );
    const {
      host, processes, services, at: now,
    } = snapshot;
    const memory = percentOf(host.memory.usedBytes, host.memory.totalBytes);
    const [volume = { path: '/', usedBytes: 0, totalBytes: 0 }] = host.disks;
    const disk = percentOf(volume.usedBytes, volume.totalBytes);
    this.#draw('cpu', host.cpuPercent);
    this.#draw('memory', memory);
    this.#draw('disk', disk);
    drawCores(at('cpu-cores'), host.perCore);
    at('cpu-text').textContent = host.cpuPercent === null ? 'Medindo'
      : `${Math.round(host.cpuPercent)}% em ${host.perCore.length} núcleos`;
    at('cpu-load').textContent = `Carga em 1, 5 e 15 min: ${host.load
      .map((value) => value.toFixed(2).replace('.', ',')).join(' · ')}`;
    at('memory-text').textContent = `${formatBytes(host.memory.usedBytes)} de ${formatBytes(host.memory.totalBytes)}`;
    at('memory-parts').textContent = `API e site: ${formatBytes(host.memory.processBytes)}`;
    at('disk-text').textContent = `${formatBytes(volume.usedBytes)} de ${formatBytes(volume.totalBytes)}`;
    const total = (field: 'readBytes' | 'writeBytes') => formatBytes(
      processes.reduce((sum, process) => sum + (process[field] ?? 0), 0),
    );
    at('disk-rate').textContent = `API e site: ${total('readBytes')} lidos, ${total('writeBytes')} escritos`;
    document.querySelectorAll<HTMLElement>('[data-service]').forEach((card) => {
      const [text, tone] = states[services[card.dataset.service!] ?? ''] ?? ['Desconhecido', 'warn'];
      setChip(card.querySelector<HTMLElement>('[data-state]')!, text, tone);
    });
    at('no-process').hidden = processes.length > 0;
    setRows(at('processes'), processes.map((process) => Screen.#row(process, now)));
  }

  #draw(name: 'cpu' | 'memory' | 'disk', value: number | null): void {
    const line = this.#lines[name];
    if (value !== null) {
      line.push(value);
      line.splice(0, Math.max(0, line.length - kept));
    }
    drawRing(at(`${name}-ring`), value);
    drawLine(at(`${name}-line`), line);
  }

  static #row(process: ProcessView, now: number): HTMLTableRowElement {
    const [state, tone] = states[process.status] ?? [process.status, 'warn'];
    return newRow([
      `${process.name} ${process.id}`, newChip(state!, tone!),
      `${process.cpuPercent.toFixed(0)}%`, formatBytes(process.memoryBytes),
      String(process.restarts), formatTime(now - process.startedAt),
    ]);
  }

  static #files(files: readonly { name: string; text: string }[]): void {
    at('nginx-texts').replaceChildren(...files.flatMap(({ name, text }) => {
      const title = Object.assign(document.createElement('h3'), { textContent: name });
      const body = Object.assign(document.createElement('pre'), { textContent: text, tabIndex: 0 });
      return [title, body];
    }));
  }

  static #notice(text: string, tone: string): void {
    const notice = at('notice');
    notice.textContent = text;
    notice.dataset.tone = tone;
    notice.hidden = false;
  }
}

new Screen().start();
