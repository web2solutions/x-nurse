import { readFileSync } from 'node:fs';
import type { ChangeSetRow } from '@x-nurse/application';

/**
 * The four complete team programs of the seed (011/FR-008, 016/FR-023): every day each one
 * promises, 5 to 6 catalog exercises a day. The rows live in data/demo-programs.json so the
 * e2e suite reads the same programs the seed publishes. Written by the seed itself, so no
 * deny-list term.
 */
const demoPrograms = JSON.parse(readFileSync(
  new URL('../data/demo-programs.json', import.meta.url),
  'utf8',
)) as readonly ChangeSetRow[];

export default demoPrograms;
