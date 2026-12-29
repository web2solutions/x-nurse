import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { closedHours } from '../../../infra/server/panel/guard.ts';
import RequestArchive from '../../../infra/server/panel/request-archive.ts';
import addLateRequest from '../../../infra/server/test/late-request.ts';
import Requests, { type RequestAsk } from '../../../infra/server/panel/requests.ts';

const all: RequestAsk = {
  host: null, cause: null, origin: null, network: null, text: '', from: 0, before: null,
};

it('040/AC-009.3 an open list stays the same when a country is discovered before a late request', () => {
  const file = new Database(':memory:', { strict: true });
  const requests = new Requests(file, {
    hosts: ['x-coach.app'],
    country: async () => null,
    names: async () => [],
    close: async () => true,
    closedHours,
    own: [],
  });
  file.exec(`INSERT INTO request (at, network, address, host, method, path, status, bytes,
    ms, serviceMs, agent, source, odd, code, cause)
    VALUES (1, '203.0.113.8', '203.0.113.8', 'x-coach.app', 'GET', '/first', 200, 1, 1, NULL,
    'lab', '', 0, '', 'fine')`);
  // The discovery takes a number of the clock that no request has.
  new RequestArchive(file).enrichCountry('203.0.113.8', 'BR');
  const { snapshot, total } = requests.find(all);
  expect(total).toBe(1);

  addLateRequest(file, 1, '203.0.113.8');

  expect(requests.find({ ...all, snapshot }).total).toBe(1);
  expect(requests.find(all).total).toBe(2);
  file.close();
});
