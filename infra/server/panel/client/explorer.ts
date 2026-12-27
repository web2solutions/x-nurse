import type {
  Ask, RowsView, StructureView, TableEntry, Told,
} from '../views.ts';
import { formatBytes } from './charts.ts';
import {
  at, newChip, newRow, setText, whole,
} from './screen.ts';

type Send = (ask: Ask) => Promise<Told>;
type Part = 'rows' | 'structure' | 'sql';
type Kept = { table: string; draft: string; history: string[]; favorites: string[] };

const keptName = 'xnurse-panel-explorer';
const empty: Kept = {
  table: '', draft: '', history: [], favorites: [],
};
const longestHistory = 20;
const shownCell = 80;

const make = <Name extends keyof HTMLElementTagNameMap>(
  name: Name,
  textContent = '',
  className = '',
): HTMLElementTagNameMap[Name] => Object.assign(
    document.createElement(name),
    { textContent, className },
  );

/** The screen of the data (035/AC-017.15). It keeps the last table and the queries here. */
export default class ExplorerScreen {
  readonly #send: Send;

  #kept: Kept = ExplorerScreen.#recall();

  #tables: TableEntry[] = [];

  #part: Part = 'rows';

  #page = 0;

  #sort: string | null = null;

  #down = false;

  /** An answer that arrives after another question was asked is not shown. */
  #asked = 0;

  constructor(send: Send) {
    this.#send = send;
    at('data-search').addEventListener('input', () => this.#list());
    at('data-find').addEventListener('submit', (event) => {
      event.preventDefault();
      this.#page = 0;
      this.#rows();
    });
    at('data-back').addEventListener('click', () => { this.#page -= 1; this.#rows(); });
    at('data-next').addEventListener('click', () => { this.#page += 1; this.#rows(); });
    (['rows', 'structure', 'sql'] as const).forEach((part) => {
      at(`data-show-${part}`).addEventListener('click', () => this.#turn(part));
    });
    const editor = at<HTMLTextAreaElement>('sql-text');
    editor.value = this.#kept.draft;
    editor.addEventListener('input', () => this.#keep({ draft: editor.value }));
    editor.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        this.#query();
      }
    });
    at('sql-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.#query();
    });
    at('sql-favorite').addEventListener('click', () => {
      const text = editor.value.trim();
      const { favorites } = this.#kept;
      if (text !== '') {
        this.#keep({
          favorites: favorites.includes(text) ? favorites.filter((each) => each !== text)
            : [text, ...favorites].slice(0, longestHistory),
        });
        this.#shelves();
      }
    });
    at('row-close').addEventListener('click', () => at<HTMLDialogElement>('row').close());
    this.#shelves();
  }

  /** The owner opened the screen. */
  async open(): Promise<void> {
    if (this.#tables.length > 0) {
      return;
    }
    const told = await this.#send({ kind: 'tables' });
    if (!told.ok) {
      setText('data-note', told.message);
      return;
    }
    this.#tables = told.value as TableEntry[];
    this.#list();
    const known = this.#tables.find(({ name }) => name === this.#kept.table)
      ?? this.#tables.find(({ open }) => open);
    if (known) {
      this.#choose(known.name);
    }
  }

  #list(): void {
    const wanted = at<HTMLInputElement>('data-search').value.trim().toLowerCase();
    const found = this.#tables.filter(({ name }) => name.includes(wanted));
    at('data-tables').replaceChildren(...found.map(({ name, rows, open }) => {
      const line = make('li');
      const button = Object.assign(make('button'), { type: 'button' });
      button.append(make('span', name), make('span', open ? whole(rows) : 'fechada', 'subtle'));
      if (name === this.#kept.table) {
        button.setAttribute('aria-current', 'true');
      }
      button.addEventListener('click', () => this.#choose(name));
      line.append(button);
      return line;
    }));
    setText('data-count', found.length === 0 ? 'Nenhuma tabela com esse nome.'
      : `${found.length} de ${this.#tables.length} tabelas`);
  }

  #choose(table: string): void {
    this.#keep({ table });
    this.#page = 0;
    this.#sort = null;
    this.#down = false;
    at<HTMLInputElement>('data-text').value = '';
    this.#list();
    const open = this.#tables.find(({ name }) => name === table)?.open ?? false;
    this.#turn(open && this.#part !== 'structure' ? 'rows' : 'structure');
  }

  #turn(part: Part): void {
    this.#part = part;
    (['rows', 'structure', 'sql'] as const).forEach((each) => {
      at(`data-${each}`).hidden = each !== part;
      at(`data-show-${each}`).setAttribute('aria-pressed', String(each === part));
    });
    setText('data-title', part === 'sql' ? 'Consulta SQL' : this.#kept.table || 'Escolha uma tabela');
    if (part === 'rows') {
      this.#rows();
    } else if (part === 'structure') {
      this.#structure();
    } else {
      setText('data-note', '');
      at('sql-text').focus();
    }
  }

  async #ask(ask: Ask): Promise<Told | null> {
    this.#asked += 1;
    const turn = this.#asked;
    setText('data-note', 'Lendo…');
    const told = await this.#send(ask);
    if (turn !== this.#asked) {
      return null;
    }
    setText('data-note', told.ok ? '' : told.message);
    return told;
  }

  async #rows(): Promise<void> {
    const told = await this.#ask({
      kind: 'rows',
      table: this.#kept.table,
      page: this.#page,
      sort: this.#sort,
      down: this.#down,
      find: at<HTMLInputElement>('data-text').value,
    });
    if (told === null) {
      return;
    }
    const view = told.ok ? told.value as RowsView : { columns: [], rows: [], more: false };
    this.#draw('rows', view, (column) => {
      this.#down = this.#sort === column && !this.#down;
      this.#sort = column;
      this.#page = 0;
      this.#rows();
    });
    if (told.ok && view.rows.length === 0) {
      setText('data-note', at<HTMLInputElement>('data-text').value === '' ? 'Esta tabela está vazia.'
        : 'Nenhuma linha tem esse texto.');
    }
    at<HTMLButtonElement>('data-back').disabled = this.#page === 0;
    at<HTMLButtonElement>('data-next').disabled = !view.more;
    setText('data-page', `Página ${this.#page + 1}`);
  }

  async #structure(): Promise<void> {
    const told = this.#kept.table === '' ? null
      : await this.#ask({ kind: 'structure', table: this.#kept.table });
    if (!told?.ok) {
      return;
    }
    const {
      columns, indexes, constraints, rows, bytes, open,
    } = told.value as StructureView;
    setText('structure-words', `Cerca de ${whole(rows)} linhas, ${formatBytes(bytes)} com os índices. ${
      open ? '' : 'As linhas são fechadas: têm dados de pessoas ou segredos.'}`);
    at('structure-columns').replaceChildren(...columns.map((column) => newRow([
      column.name, column.type, column.key ? newChip('Chave', 'good') : '',
      column.empty ? 'pode faltar' : 'obrigatória', column.byDefault ?? '',
      column.open ? 'aberta' : 'fechada',
    ])));
    at('structure-indexes').replaceChildren(...indexes.map((index) => newRow([
      index.name, index.rule.replace(/^CREATE (UNIQUE )?INDEX \S+ ON \S+ USING /u, '$1'),
      index.uses === 0 ? 'nunca usado' : `${whole(index.uses)} vezes`, formatBytes(index.bytes),
    ])));
    at('structure-rules').replaceChildren(...constraints.map(({ name, rule }) => newRow([name, rule])));
  }

  async #query(): Promise<void> {
    const text = at<HTMLTextAreaElement>('sql-text').value.trim().replace(/;\s*$/u, '');
    if (text === '') {
      return;
    }
    const started = performance.now();
    const told = await this.#ask({ kind: 'sql', text });
    if (told === null) {
      return;
    }
    const view = told.ok ? told.value as RowsView : { columns: [], rows: [], more: false };
    this.#draw('sql', view);
    if (told.ok) {
      setText('data-note', `${view.rows.length} linhas em ${whole(performance.now() - started)} ms${
        view.more ? '. Há mais: são mostradas as primeiras.' : '.'}`);
      this.#keep({
        history: [text, ...this.#kept.history.filter((each) => each !== text)]
          .slice(0, longestHistory),
      });
      this.#shelves();
    }
  }

  #draw(part: 'rows' | 'sql', { columns, rows }: RowsView, sort?: (column: string) => void): void {
    const head = make('tr');
    columns.forEach((column) => {
      const cell = Object.assign(make('th'), { scope: 'col' });
      if (sort) {
        const button = Object.assign(make('button', column), { type: 'button' });
        button.addEventListener('click', () => sort(column));
        cell.append(button);
        if (this.#sort === column) {
          cell.setAttribute('aria-sort', this.#down ? 'descending' : 'ascending');
        }
      } else {
        cell.textContent = column;
      }
      head.append(cell);
    });
    if (columns.length > 0) {
      head.append(Object.assign(make('th', 'Detalhe'), { scope: 'col' }));
    }
    at(`${part}-head`).replaceChildren(head);
    at(`${part}-body`).replaceChildren(...rows.map((row, index) => {
      const more = Object.assign(make('button', 'Ver'), { type: 'button' });
      more.setAttribute('aria-label', `Ver a linha ${index + 1} inteira`);
      more.addEventListener('click', () => ExplorerScreen.#detail(columns, row));
      return newRow([...row.map((value) => (
        value === null ? make('span', 'vazio', 'subtle')
          : value.slice(0, shownCell) + (value.length > shownCell ? '…' : ''))), more]);
    }));
  }

  static #detail(columns: readonly string[], row: readonly (string | null)[]): void {
    at('row-values').replaceChildren(...columns.flatMap((column, index) => {
      const value = row[index] ?? null;
      let text = value ?? 'vazio';
      if (/^[[{]/u.test(text)) {
        try {
          text = JSON.stringify(JSON.parse(text), null, 2);
        } catch {
          // It only looks like JSON, or it was cut: it is shown as it is.
        }
      }
      return [make('dt', column), make('dd', text, value === null ? 'subtle' : 'whole')];
    }));
    at<HTMLDialogElement>('row').showModal();
  }

  /** The kept queries. A click brings one back, and runs nothing by itself. */
  #shelves(): void {
    const fill = (id: string, texts: readonly string[]) => {
      at(id).replaceChildren(...texts.map((text) => {
        const line = make('li');
        const button = Object.assign(make('button', text.replace(/\s+/gu, ' ').slice(0, 120)), {
          type: 'button',
        });
        button.addEventListener('click', () => {
          at<HTMLTextAreaElement>('sql-text').value = text;
          this.#keep({ draft: text });
          at('sql-text').focus();
        });
        line.append(button);
        return line;
      }));
      at(`${id}-none`).hidden = texts.length > 0;
    };
    fill('sql-favorites', this.#kept.favorites);
    fill('sql-history', this.#kept.history);
  }

  #keep(change: Partial<Kept>): void {
    this.#kept = { ...this.#kept, ...change };
    try {
      localStorage.setItem(keptName, JSON.stringify(this.#kept));
    } catch {
      // A browser that keeps nothing still explores.
    }
  }

  static #recall(): Kept {
    try {
      return { ...empty, ...JSON.parse(localStorage.getItem(keptName) ?? '{}') as Partial<Kept> };
    } catch {
      return empty;
    }
  }
}
