import { describe, expect, it } from 'bun:test';
import { householdPassword, openHousehold } from './household';
import { appRoutes } from './routes';
import { renderShell } from './shell';

const person = {
  email: 'person@example.com',
  password: householdPassword,
  display: 'Ana',
};

describe('household screens', () => {
  it('signs in through forms and uses the home, stock, and schedule', async () => {
    expect(renderShell('/home')).toContain('data-screen="/sign-in"');
    const session = openHousehold('/checkout');
    expect(session.html().includes('checkout')).toBe(false);
    expect(session.html()).toContain('Email');
    expect(session.html()).toContain('Sign in');
    await session.act('locale');
    expect(session.html()).toContain('Entrar');
    await session.act('locale');
    await session.act('go:/inventory');
    await session.act('tab-register');
    await session.act('tab-sign');
    await session.act('tab-register');
    expect(session.html()).toContain('Create account');
    await session.act('register', {});
    expect(session.html()).toContain('Check the highlighted fields.');
    await session.act('register', person);
    expect(session.html()).toContain('Confirm your email');
    await session.act('confirm');
    await session.act('sign-in', { email: person.email, password: 'wrong' });
    expect(session.html()).toContain('Check the highlighted fields.');
    await session.act('sign-in', person);
    expect(session.html()).toContain('Active items');
    expect(session.html()).toContain('Ana');
    await session.act('show-password');
    await session.act('more');
    expect(session.html()).toContain('go:/protocol');
    await session.act('go:/inventory');
    await session.act('add-item', {
      name: '', total: '10', unit: 'mg', volume: '2',
    });
    expect(session.html()).toContain('name');
    await session.act('add-item', {
      name: 'Vial', total: 'nope', unit: 'mg', volume: '2',
    });
    await session.act('add-item', {
      name: 'Vial', total: '10', unit: 'mg', volume: '2',
    });
    expect(session.html()).toContain('5 mg/ml');
    expect(session.html()).toContain('2027-01-28');
    await session.act('go:/home');
    const confirm = session.html().match(/confirm-dose:dose-\d+/u);
    await session.act(confirm?.[0] ?? '');
    expect(session.html()).toContain('No doses today.');
    await session.act('confirm-dose:missing');
    expect(session.html()).toContain('missing');
    await session.act('go:/schedule');
    expect(session.html()).toContain('Taken 1');
    const undo = session.html().match(/undo-dose:dose-\d+/u);
    await session.act(undo?.[0] ?? '');
    await session.act('go:/inventory');
    await session.act('add-item', {
      name: 'Second', total: '0.1', unit: 'mg', volume: '2',
    });
    await session.act('go:/home');
    const confirms = [...session.html().matchAll(/confirm-dose:(dose-\d+)/gu)];
    const doseId = confirms.at(-1)?.[1] ?? '';
    await session.act(`confirm-dose:${doseId}`);
    expect(session.html()).toContain('does not cover');
    await session.act(`undo-dose:${doseId}`);
    expect(session.html()).toContain('no confirmation');
    await session.act(`reject-dose:${doseId}`);
    await session.act('go:/inventory');
    await session.act('add-item', {
      name: 'Sealed', total: '5', unit: 'mg', volume: '0',
    });
    const prepare = session.html().match(/reconstitute:item-\d+/u);
    await session.act(prepare?.[0] ?? '');
    const end = session.html().match(/finish:item-\d+/u);
    await session.act(end?.[0] ?? '');
    const drop = session.html().match(/discard:item-\d+/u);
    await session.act(drop?.[0] ?? '');
    await session.act('go:/protocol');
    await session.act('save-protocol', {
      name: 'Morning', substance: 'Vial', dose: '0.25', unit: 'mg', time: '08:00',
    });
    await session.act('save-protocol', {
      name: 'Morning', substance: 'Vial', dose: '0.25', unit: 'mg', time: '08:00',
    });
    expect(session.html()).toContain('open cycle');
    await session.act('go:/profile');
    await session.act('save-profile', {
      weight: '900', goals: 'run', notes: 'ok', name: 'Ana',
    });
    expect(session.html()).toContain('Check the highlighted fields.');
    await session.act('save-profile', {
      weight: '80',
      goals: 'run',
      notes: 'ok',
      name: 'Ana',
      email: person.email,
      phone: '1',
      height: '180',
      sex: 'other',
      birth: '1990-01-01',
      activity: 'active',
      training: 'mixed',
    });
    expect(session.html()).toContain('Ana');
    await session.act('go:/group');
    await session.act('save-group', { groupName: 'House', timeZone: 'America/Sao_Paulo', mode: 'manual' });
    await session.act('go:/members');
    await session.act('add-member', { name: 'Kid', role: 'child' });
    expect(session.html()).toContain('Kid');
    await session.act('go:/progress');
    await session.act('add-progress', { weight: '80', note: 'day', angle: 'front' });
    const remove = session.html().match(/delete-progress:progress-\d+/u);
    await session.act(remove?.[0] ?? '');
    await session.act('go:/catalog');
    await session.act('save-compound', {
      name: 'Blend', component: 'A', quantity: '1', unit: 'mg',
    });
    expect(session.html()).toContain('Blend');
    await session.act('go:/compare');
    await session.act('compare', { first: 'Vial', second: 'Other' });
    expect(session.html()).toContain('in stock');
    await session.act('go:/calculator');
    await session.act('calculate', {
      total: '10', volume: '2', target: '250', unit: 'mcg',
    });
    expect(session.html()).toContain('mg/ml');
    await session.act('go:/simulator');
    await session.act('calibrate', { value: '500', unit: 'ng/dL' });
    expect(session.html()).toContain('no half-life');
    await session.act('go:/proposal');
    await session.act('propose', { text: '0.25 mg' });
    await session.act('confirm-proposal');
    expect(session.html()).toContain('saved');
    await session.act('go:/orders');
    await session.act('add-order', { amount: '10', state: 'open' });
    await session.act('go:/lab');
    await session.act('add-lab', { analyte: 'Testosterone', value: '500', unit: 'ng/dL' });
    await session.act('go:/affiliate');
    await session.act('coupon', { coupon: 'save' });
    expect(session.html()).toContain('not accepted');
    await session.act('go:/news');
    await session.act('go:/feed');
    expect(session.html()).toContain('protocol started');
    await session.act('go:/public');
    await session.act('share');
    await session.act('revoke');
    expect(session.html()).toContain('revoked');
    await session.act('go:/account');
    await session.act('delete-account', { email: 'other@example.com' });
    await session.act('recover', { email: person.email });
    expect(session.html()).toContain('Recovery sent.');
    await session.act('google', { email: '' });
    await session.act('sign-out');
    expect(session.html()).toContain('Sign in');
    await session.act('google', { email: person.email });
    expect(session.html()).toContain('Active items');
    await session.act('ignored');
    expect(session.html()).toContain('ignored');
    await appRoutes.reduce(async (previous, route) => {
      await previous;
      await session.act(`go:${route}`);
      const screen = route === '/sign-in' || route === '/confirm-email' ? '/home' : route;
      expect(session.html()).toContain(`data-screen="${screen}"`);
    }, Promise.resolve());
    await session.act('go:/account');
    await session.act('delete-account', { email: person.email });
    expect(session.html()).toContain('deleted');
  });

  it('confirms a dose against sufficient stock and undoes it back to pending', async () => {
    const session = openHousehold('/home');
    await session.act('register', person);
    await session.act('confirm');
    await session.act('sign-in', person);
    await session.act('add-item', {
      name: 'Amp', total: '10', unit: 'mg', volume: '2',
    });
    await session.act('add-item', {
      name: 'Amp2', total: '5', unit: 'mg', volume: '1',
    });
    await session.act('go:/home');
    const confirms = [...session.html().matchAll(/confirm-dose:(dose-\d+)/gu)];
    expect(confirms.length).toBeGreaterThanOrEqual(2);
    const doseId = confirms[0]?.[1] ?? '';
    await session.act(`confirm-dose:${doseId}`);
    await session.act('go:/feed');
    expect(session.html()).toContain('dose confirmed');
    await session.act(`undo-dose:${doseId}`);
    await session.act('go:/home');
    expect(session.html()).toContain(`confirm-dose:${doseId}`);
  });

  it('exercises the form fallbacks and unknown-item branches', async () => {
    const session = openHousehold('/home');
    await session.act('share');
    await session.act('add-item', { name: 'Open', total: '10', volume: '2' });
    await session.act('add-item', { name: 'Bare' });
    await session.act('reconstitute:item-999');
    await session.act('finish:item-999');
    await session.act('discard:item-999');
    await session.act('save-protocol', {});
    await session.act('save-profile', { weight: '80' });
    await session.act('save-group', {});
    await session.act('add-progress', {});
    await session.act('save-compound', {});
    await session.act('save-compound', { component: 'A' });
    await session.act('propose', {});
    await session.act('add-order', {});
    await session.act('add-lab', {});
    await session.act('register', { email: 'fallback@example.com', password: householdPassword });
    expect(session.html()).toContain('Confirm your email');
    await session.act('confirm');
    await session.act('sign-in', { email: 'fallback@example.com', password: householdPassword });
    await session.act('add-member', {});
    await session.act('go:/members');
    expect(session.html()).toContain('dependent');
    await session.act('go:/inventory');
    expect(session.html()).toContain('5 mg/ml');
    await session.act('go:/catalog');
    expect(session.html()).toContain('compound');
    expect(session.html()).toContain('A');
    await session.act('go:/feed');
    expect(session.html()).toContain('protocol started');
    await session.act('go:/compare');
    await session.act('compare', { first: 'Nope', second: 'Nada' });
    expect(session.html()).toContain('not in stock');
    await session.act('go:/calculator');
    await session.act('calculate', { total: '10', volume: '2', target: '250' });
    expect(session.html()).toContain('mg/ml');
    await session.act('calculate', { total: '0', volume: '0', target: '0' });
    await session.act('go:/account');
    await session.act('delete-account', { email: '' });
    expect(session.html()).toContain('Type the account email.');
  });
});
