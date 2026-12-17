import { describe, expect, it } from 'bun:test';
import type {
  CustomerContext, CustomerSessions, DeskResult, DoseSchedule, InjectionSites, ProtocolDesk,
  ProtocolProposals, RoutineWindows,
} from '@x-nurse/application';
import type { AccessReader } from './auth-controller';
import CustomerGate from './customer-gate';
import InjectionSitesController from './injection-sites-controller';
import type { ApiRequest } from './router';
import ScheduleController from './schedule-controller';

// Unit level of the refusal branches the route suites reach only through the full stack
// (XNU-175): the 409 of a refused site add, the 400 of an invalid confirm body, and the
// 409 of a refused detail edit.

const customer: CustomerContext = {
  accountId: '00000000-0000-4000-8000-00000000000a',
  groupId: '11111111-1111-4111-8111-111111111111',
  timeZone: 'UTC',
  confirmationMode: 'manual',
  memberId: '00000000-0000-4000-8000-0000000000b1',
  role: 'owner',
};

const sessions = {
  customer: () => Promise.resolve(customer),
} as unknown as CustomerSessions;
const readAccess: AccessReader = () => customer.accountId;
const gate = new CustomerGate(sessions, readAccess);

const request = (body: unknown): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: 'Bearer t' },
  body,
  params: { id: '00000000-0000-4000-8000-0000000000d1' },
});

describe('injection-sites controller refusals (XNU-175)', () => {
  it('answers 409 with the refusal code when the application refuses the site', async () => {
    const sites = {
      add: () => Promise.resolve({ status: 'refused', code: 'label_invalid' }),
    } as unknown as InjectionSites;
    const controller = new InjectionSitesController(sites, gate);
    const answer = await controller.add(request({ label: 'Panturrilha esquerda' }));
    expect(answer).toEqual({ status: 409, body: { code: 'label_invalid', fields: [] } });
  });
});

describe('schedule controller validation branches (XNU-175)', () => {
  const schedule = {} as unknown as DoseSchedule;
  const sites = {} as unknown as InjectionSites;
  const windows = {} as unknown as RoutineWindows;

  it('answers 400 validation_failed on a confirm body with a non-uuid siteId', async () => {
    const desk = {} as unknown as ProtocolDesk;
    const proposals = {} as unknown as ProtocolProposals;
    const controller = new ScheduleController(schedule, sites, desk, proposals, windows, gate);
    const answer = await controller.decide(request({ siteId: 'not-a-uuid' }), 'confirm');
    expect(answer.status).toBe(400);
    expect(answer.body).toMatchObject({ code: 'validation_failed', fields: ['siteId'] });
  });

  it('answers 409 with the desk refusal code when the detail edit is refused', async () => {
    const refused: DeskResult<unknown> = { status: 'refused', code: 'not_editable' };
    const desk = { updateDetail: () => Promise.resolve(refused) } as unknown as ProtocolDesk;
    const proposals = {} as unknown as ProtocolProposals;
    const controller = new ScheduleController(schedule, sites, desk, proposals, windows, gate);
    const answer = await controller.detail(request({ description: 'ajuste' }));
    expect(answer).toEqual({ status: 409, body: { code: 'not_editable', fields: [] } });
  });
});
