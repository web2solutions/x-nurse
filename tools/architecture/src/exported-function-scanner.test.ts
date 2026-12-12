import { describe, expect, it } from 'bun:test';
import ExportedFunctionScanner from './exported-function-scanner.ts';

const scanner = new ExportedFunctionScanner();

describe('ExportedFunctionScanner (XNU-37)', () => {
  it('finds exported function declarations and exported arrow or function expressions', () => {
    const text = [
      'export function planted() { return 1; }',
      'export const arrow = () => 2;',
      'export const expression = function named() { return 3; };',
      'export default function () { return 4; }',
    ].join('\n');
    expect(scanner.scan('planted.ts', text)).toEqual(['planted', 'arrow', 'expression', 'default']);
  });

  it('ignores classes, private functions, constants, and types', () => {
    const text = [
      'function helper() { return 1; }',
      'export class Rule { apply() { return helper(); } }',
      'export const limit = 3;',
      'export type Shape = { size: number };',
      'export interface Port { run(): void }',
      'const limitValue = 3;',
      'export { limitValue };',
    ].join('\n');
    expect(scanner.scan('clean.ts', text)).toEqual([]);
  });

  it('finds local functions exported by name, renamed or not', () => {
    const text = [
      'function hidden() { return 1; }',
      'const arrow = () => 2;',
      'export { hidden, arrow as renamed };',
      "export { other } from './other.ts';",
    ].join('\n');
    expect(scanner.scan('reexport.ts', text)).toEqual(['hidden', 'renamed']);
  });
});
