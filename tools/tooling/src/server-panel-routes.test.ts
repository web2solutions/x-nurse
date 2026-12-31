// 035/AC-017.8: the panel says how each address of each host is served, from the file of nginx.
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { routesOf } from '../../../infra/server/panel/routes.ts';

const file = (host: string) => readFileSync(`infra/server/files/nginx/${host}.conf`, 'utf8');
const site = routesOf(file('x-coach.app'), 'x-coach.app');
const at = (address: string) => site.find((route) => route.address.includes(address));

describe('how a host is served (035/AC-017.8)', () => {
  it('serves every public page from files, and passes only /v1/ to a program', () => {
    expect(at('= /icon.svg')).toMatchObject({
      how: 'files', to: '/opt/xnurse/current/apps/site/src/app/icon.svg',
    });
    expect(site.find(({ address }) => address === '/')).toEqual({
      address: '/',
      how: 'files',
      to: '/opt/xnurse/current/pages$page_file, /opt/xnurse/current/apps/site/public$uri',
      cache: 'no-cache',
    });
    expect(at('^~ /app/')).toMatchObject({ how: 'files' });
    const passed = site.filter(({ how }) => how === 'program');
    expect(passed.length).toBeGreaterThan(0);
    passed.forEach((route) => {
      expect(route.to).toBe('API');
      expect(route.address).toContain('/v1');
    });
  });

  it('says what redirects and what is refused, and hides what no visitor reaches', () => {
    expect(at('= /app')).toMatchObject({ how: 'redirect', to: '/app/' });
    expect(at('^~ /internal/')).toMatchObject({ how: 'refused', to: '404' });
    expect(at('share_kind')).toMatchObject({ how: 'redirect' });
    expect(at('^~ /pages/')).toBeUndefined();
  });

  it('reads every host of the repository, and nothing for one that is not there', () => {
    ['api.x-coach.app', 'office.x-coach.app', 'painel.x-coach.app'].forEach((host) => {
      expect(routesOf(file(host), host).length, host).toBeGreaterThan(0);
    });
    expect(routesOf(file('x-coach.app'), 'other.example')).toEqual([]);
    expect(routesOf('', 'x-coach.app')).toEqual([]);
  });
});
