import type { ActionName } from '../actions.ts';
import type { ProcessView, Snapshot } from '../metrics.ts';
import {
  drawCores, drawLine, drawRing, formatBytes, formatTime,
} from './charts.ts';

type Message =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'unavailable' }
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
  return: 'A versão anterior está em uso.',
  'update-on': 'Deploy automático ligado.',
  'update-off': 'Deploy automático pausado.',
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
  return: [
    'Voltar à versão anterior?',
    'A versão atual não volta sozinha. Os dados do banco não mudam. '
      + 'Se a versão usar outro Bun, o produto para por alguns segundos.',
    'Voltar',
  ],
};

const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const percentOf = (used: number, total: number) => (total === 0 ? 0 : (used / total) * 100);
const short = (commit: string | null) => (commit === null ? 'nenhuma' : commit.slice(0, 8));

/** The screen of the panel (035/FR-017). It shows what arrives, and sends action names. */
class Screen {
  readonly #lines = { cpu: [] as number[], memory: [] as number[], disk: [] as number[] };

  readonly #buttons = [...document.querySelectorAll<HTMLButtonElement>('button[data-action]')];

  #socket: WebSocket | null = null;

  #snapshot: Snapshot | null = null;

  #waiting = false;

  #active = false;

  start(): void {
    this.#buttons.forEach((button) => button.addEventListener('click', () => {
      this.#choose(button.dataset.action as ActionName);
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

  #connect(): void {
    const socket = new WebSocket(`${window.location.origin.replace('http', 'ws')}/vivo`);
    this.#socket = socket;
    socket.addEventListener('open', () => Screen.#chip(at('stream'), 'Ao vivo', 'good'));
    socket.addEventListener('message', ({ data }) => this.#receive(JSON.parse(String(data)) as Message));
    socket.addEventListener('close', ({ code }) => {
      Screen.#chip(at('stream'), 'Sem conexão', 'bad');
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
      Screen.#chip(at('stream'), 'Ao vivo', 'good');
      this.#show(message.snapshot);
    } else if (message.type === 'unavailable') {
      Screen.#chip(at('stream'), 'Servidor não responde', 'bad');
    } else {
      this.#waiting = false;
      Screen.#notice(message.ok ? done[message.action] : message.message, message.ok ? 'good' : 'bad');
    }
    this.#refresh();
  }

  #choose(action: ActionName): void {
    const words = guarded[action];
    if (!words) {
      this.#ask(action);
      return;
    }
    const dialog = at<HTMLDialogElement>('confirm');
    const code = at<HTMLInputElement>('confirm-code');
    [at('confirm-title').textContent, at('confirm-text').textContent] = words;
    [, , at('confirm-go').textContent] = words;
    code.value = '';
    dialog.returnValue = 'cancel';
    dialog.onclose = () => {
      if (dialog.returnValue === 'go') {
        this.#ask(action, code.value);
      }
    };
    dialog.showModal();
    code.focus();
  }

  #ask(action: ActionName, code?: string): void {
    this.#waiting = this.#send({ type: 'action', action, code });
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
        || (verb === 'return' && release?.former === null);
      Object.assign(button, { disabled: !online || this.#waiting || useless });
    });
  }

  #show({
    host, processes, services, release, at: now,
  }: Snapshot): void {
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
      Screen.#chip(card.querySelector<HTMLElement>('[data-state]')!, text, tone);
    });
    at('release').textContent = release.current === null ? 'Nenhuma versão instalada'
      : `Em uso: ${short(release.current)}, há ${formatTime(now - (release.since ?? now))}`;
    at('former').textContent = `Anterior: ${short(release.former)}`;
    at('automatic').textContent = `Deploy automático: ${release.automatic ? 'ligado' : 'pausado'}`;
    const toggle = at<HTMLButtonElement>('toggle-update');
    toggle.dataset.action = release.automatic ? 'update-off' : 'update-on';
    toggle.textContent = release.automatic ? 'Pausar deploy' : 'Ligar deploy';
    at('no-process').hidden = processes.length > 0;
    at('processes').replaceChildren(...processes.map((process) => Screen.#row(process, now)));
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
    const row = document.createElement('tr');
    const [state, tone] = states[process.status] ?? [process.status, 'warn'];
    [
      `${process.name} ${process.id}`, '',
      `${process.cpuPercent.toFixed(0)}%`, formatBytes(process.memoryBytes),
      String(process.restarts), formatTime(now - process.startedAt),
    ].forEach((text) => { row.insertCell().textContent = text; });
    const chip = document.createElement('span');
    chip.className = 'chip';
    Screen.#chip(chip, state!, tone!);
    row.cells[1]!.append(chip);
    return row;
  }

  static #chip(chip: HTMLElement, text: string, tone: string): void {
    // A status that did not change is not announced again.
    if (chip.textContent !== text) {
      Object.assign(chip, { textContent: text });
    }
    chip.setAttribute('data-tone', tone);
  }

  static #notice(text: string, tone: string): void {
    const notice = at('notice');
    notice.textContent = text;
    notice.dataset.tone = tone;
    notice.hidden = false;
  }
}

new Screen().start();
