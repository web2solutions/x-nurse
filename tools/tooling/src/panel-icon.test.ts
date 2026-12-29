import { expect, it } from 'bun:test';
import Panel from '../../../infra/server/panel/panel.ts';

it('answers the icon that a browser asks by itself, before the sign-in (XNU-542)', async () => {
  const panel = new Panel({
    origin: 'https://painel.x-coach.app',
  } as unknown as ConstructorParameters<typeof Panel>[0]);
  const answer = await panel.fetch(
    new Request('https://painel.x-coach.app/favicon.ico'),
    { upgrade: () => false },
  );
  expect([answer!.status, answer!.headers.get('location')]).toEqual([301, '/icone.svg']);
});
