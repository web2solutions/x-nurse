import type { ActionName } from '../actions.ts';
import type { Problem } from '../advice.ts';
import type { NginxSettings } from '../nginx-settings.ts';

export type Asked = { action: ActionName; settings?: NginxSettings };

export const at = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
export const short = (commit: string | null) => commit?.slice(0, 8) ?? 'nenhuma';
export const decimal = (value: number, places = 1) => value.toFixed(places).replace('.', ',');
export const whole = (value: number) => Math.round(value).toLocaleString('pt-BR');

/** A date and time that does not depend on the clock settings of the server. */
export const moment = (value: number) => new Date(value).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});

export function setChip(chip: HTMLElement, text: string, tone: string): void {
  // A status that did not change is not announced again.
  if (chip.textContent !== text) {
    Object.assign(chip, { textContent: text });
  }
  chip.setAttribute('data-tone', tone);
}

export function newChip(text: string, tone: string): HTMLSpanElement {
  const chip = document.createElement('span');
  chip.className = 'chip';
  setChip(chip, text, tone);
  return chip;
}

export function newRow(cells: readonly (string | Node)[]): HTMLTableRowElement {
  const row = document.createElement('tr');
  cells.forEach((cell) => row.insertCell().append(cell));
  return row;
}

/** Only what changed is written, so that a selection or a scroll is not lost every two seconds. */
export function setRows(body: HTMLElement, rows: readonly HTMLTableRowElement[]): void {
  const next = rows.map(({ outerHTML }) => outerHTML).join('');
  if (body.innerHTML !== next) {
    body.replaceChildren(...rows);
  }
}

/** The first thing of a screen: what needs the owner, with what to do, or that nothing does. */
export function showVerdict(id: string, problems: readonly Problem[], fine: string): void {
  const box = at(id);
  const next = JSON.stringify([problems, fine]);
  if (box.dataset.shown === next) {
    return;
  }
  box.dataset.shown = next;
  const title = document.createElement('h2');
  title.append(problems.length === 0 ? 'Nada a fazer' : 'O que fazer agora', newChip(
    problems.length === 0 ? 'Tudo certo' : `${problems.length} ${problems.length === 1 ? 'ponto' : 'pontos'}`,
    problems.length === 0 ? 'good' : 'warn',
  ));
  if (problems.length === 0) {
    box.replaceChildren(title, Object.assign(document.createElement('p'), {
      className: 'subtle', textContent: fine,
    }));
    return;
  }
  const list = document.createElement('ul');
  list.append(...problems.map(({ text, fix }) => {
    const line = document.createElement('li');
    line.append(Object.assign(document.createElement('strong'), { textContent: text }), ` ${fix}`);
    return line;
  }));
  box.replaceChildren(title, list);
}

export function setText(id: string, text: string): void {
  const target = at(id);
  if (target.textContent !== text) {
    target.textContent = text;
  }
}
