import { readFileSync } from 'node:fs';
import { expect, it } from 'bun:test';

const read = (name: string) => readFileSync(`infra/server/${name}`, 'utf8');
const settings = (text: string) => {
  const found = new Map<string, string[]>();
  text.split(/\r?\n/u).forEach((line) => {
    const match = /^([A-Za-z]+)=(.*)$/u.exec(line);
    if (match?.[1] !== undefined && match[2] !== undefined) {
      found.set(match[1], [...found.get(match[1]) ?? [], match[2]]);
    }
  });
  return found;
};

it('040/T-025 isolates only the panel laboratory timer before its first setup', () => {
  // The drill and the local panel start the same laboratory.
  const script = read('test/panel-lab.sh');
  ['panel-drill.sh', 'panel-dev.sh'].forEach((name) => expect(read(`test/${name}`)).toContain('/panel-lab.sh"'));
  const install = script.indexOf('server install -m 644 /repo/infra/server/test/panel-update.timer.conf');
  expect(install).toBeGreaterThan(0);
  expect(install).toBeLessThan(script.indexOf('server /repo/infra/server/setup.sh'));
  const production = settings(read('files/xnurse-update.timer'));
  expect(production.get('OnBootSec')).toEqual(['2min']);
  expect(production.get('OnUnitInactiveSec')).toEqual(['1min']);
  expect(read('setup.sh')).not.toContain('panel-update.timer.conf');
});

it('040/T-025 removes automatic laboratory triggers while keeping a real future timer', () => {
  const timer = settings(read('test/panel-update.timer.conf'));
  ['OnActiveSec', 'OnBootSec', 'OnStartupSec', 'OnUnitActiveSec', 'OnUnitInactiveSec']
    .forEach((name) => expect(timer.get(name)).toEqual(['']));
  expect(timer.get('OnCalendar')).toEqual(['', '2099-01-01 00:00:00 UTC']);
  expect(timer.get('Persistent')).toEqual(['false']);
  expect(timer.get('OnClockChange')).toEqual(['false']);
  expect(timer.get('OnTimezoneChange')).toEqual(['false']);
  const script = read('test/panel-drill.sh');
  expect(script).toContain('ExecMainStartTimestampMonotonic');
  expect(script).not.toMatch(/mask\s+xnurse-update|ExecStart=\/bin\/true/u);
});
