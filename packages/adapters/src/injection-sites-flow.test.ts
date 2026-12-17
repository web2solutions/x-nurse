import {
  CatalogEditor, DoseSchedule, InjectionSites, InventoryKeeper,
  type CustomerContext, type OperatorContext,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresInjectionSiteStore from './postgres-injection-site-store';
import PostgresInventoryStore from './postgres-inventory-store';
import PostgresScheduleStore from './postgres-schedule-store';
import UuidSource from './uuid-source';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e1', roles: ['catalog editor'], origin: 'test',
};
const home: CustomerContext = {
  accountId: '00000000-0000-4000-8000-00000000000a',
  groupId: '11111111-1111-4111-8111-111111111111',
  timeZone: 'America/Sao_Paulo',
  confirmationMode: 'manual',
  memberId: '00000000-0000-4000-8000-0000000000b1',
  role: 'owner',
};
const sibling: CustomerContext = {
  ...home,
  accountId: '00000000-0000-4000-8000-0000000000c1',
  memberId: '00000000-0000-4000-8000-0000000000b2',
  role: 'dependent',
};

const vault = () => new HealthFieldVault({ k1: Buffer.alloc(32, 9) });

describe('member-owned injection sites on Postgres (XNU-175, 001/FR-022, FR-044, AC-022.1, AC-044.1)', () => {
  let database: Sequelize;
  let inventory: InventoryKeeper;
  let schedule: DoseSchedule;
  let sites: InjectionSites;
  let now: Date;

  /** A reconstituted 10 mg vial of a published product, in use, with the given daily times. */
  const vial = async (slug: string, times = ['21:00']) => {
    const added = await inventory.add(home, {
      productSlug: slug, quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    await inventory.reconstitute(home, added.value.id, { volumeMl: 2 });
    const cycles = await schedule.protocols(home);
    const cycle = cycles.find((protocol) => protocol.itemId === added.value.id);
    if (!cycle) throw new Error('expected a cycle');
    const edited = await schedule.edit(home, cycle.id, {
      itemId: added.value.id, doseMg: 0.5, frequency: 'daily', times,
    });
    if (edited.status !== 'ok') throw new Error('expected an edited cycle');
    return added.value.id;
  };

  const todayDose = async (customer: CustomerContext) => {
    const today = await sites.today(customer);
    const [dose] = today.doses;
    if (!dose) throw new Error('expected a dose today');
    return dose;
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'editor@example.com', 'x', ARRAY['catalog editor'])`,
      { replacements: { id: editor.operatorId } },
    );
    await database.query(
      'INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, :timeZone)',
      { replacements: { groupId: home.groupId, timeZone: home.timeZone } },
    );
    await [home, sibling].reduce(async (previous, customer) => {
      await previous;
      await database.query(
        'INSERT INTO members (id, group_id, name, role) VALUES (:memberId, :groupId, \'casa\', :role)',
        { replacements: customer },
      );
    }, Promise.resolve());
    // 02:30 UTC on 2026-12-08 is Monday 2026-12-07 in São Paulo.
    now = new Date('2026-12-08T02:30:00Z');
    const clock = { now: () => now };
    const catalogStore = new PostgresCatalogStore(database);
    const catalog = new CatalogEditor(catalogStore, clock, new UuidSource());
    const category = await catalog.createCategory(editor, {
      slug: 'c', nameEn: 'C', namePt: 'C', color: null,
    });
    if (category.status !== 'ok') throw new Error('expected a category');
    await ['bpc-157', 'tb-500'].reduce(async (previous, slug) => {
      await previous;
      const product = await catalog.create(editor, {
        slug,
        name: slug.toUpperCase(),
        type: 'peptide',
        categoryId: category.value.id,
        facts: {
          evidenceGrade: null,
          safetyGrade: null,
          regulatoryStatus: null,
          halfLife: null,
          vialSize: null,
          commonDose: null,
          primaryRoute: null,
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: 30,
        },
        texts: { summary: { pt: 'p', en: 'e' } },
      });
      if (product.status !== 'ok') throw new Error('expected a product');
      await catalog.publish(editor, product.value.id);
    }, Promise.resolve());
    const inventoryStore = new PostgresInventoryStore(database);
    const scheduleStore = new PostgresScheduleStore(database, vault());
    const ids = new UuidSource();
    inventory = new InventoryKeeper(
      inventoryStore,
      catalogStore.publicView(),
      clock,
      ids,
      scheduleStore,
    );
    schedule = new DoseSchedule(scheduleStore, inventoryStore, clock, ids, scheduleStore);
    sites = new InjectionSites(new PostgresInjectionSiteStore(database), schedule, ids);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-044.1 seeds the eight system sites and lets the member add their own at the end', async () => {
    const initial = await sites.list(home);
    expect(initial.map((site) => site.code)).toEqual([
      'abdomen-left', 'abdomen-right', 'thigh-left', 'thigh-right',
      'deltoid-left', 'deltoid-right', 'glute-left', 'glute-right',
    ]);
    expect(initial.every((site) => site.memberId === null)).toBe(true);

    const added = await sites.add(home, '  Panturrilha esquerda ');
    expect(added).toMatchObject({
      status: 'ok',
      value: { code: expect.stringMatching(/^personal-/u), label: 'Panturrilha esquerda', memberId: home.memberId },
    });
    const after = await sites.list(home);
    expect(after).toHaveLength(9);
    expect(after.at(-1)).toMatchObject({ label: 'Panturrilha esquerda', memberId: home.memberId });
    // A site a person adds belongs to that member: the sibling never sees it.
    expect(await sites.list(sibling)).toHaveLength(8);

    await expect(sites.add(home, '')).resolves.toEqual({ status: 'refused', code: 'label_invalid' });
    await expect(sites.add(home, 'x'.repeat(61))).resolves.toEqual({ status: 'refused', code: 'label_invalid' });
  });

  it('AC-022.1 suggests the rotation start and advances it per product as confirmations record sites', async () => {
    await vial('bpc-157', ['21:00', '22:00']);
    await vial('tb-500', ['21:00', '22:00']);
    const day = await sites.today(home);
    const bpc = day.doses.find((dose) => dose.dueTime === '21:00' && dose.name === 'BPC-157');
    const bpcLater = day.doses.find((dose) => dose.dueTime === '22:00' && dose.name === 'BPC-157');
    const tb = day.doses.find((dose) => dose.dueTime === '21:00' && dose.name === 'TB-500');
    if (!bpc || !bpcLater || !tb) throw new Error('expected the doses');
    // No recorded site yet: the suggestion is the first of the sequence for both products.
    expect(bpc.suggestedSite).toMatchObject({ code: 'abdomen-left', memberId: null });
    expect(tb.suggestedSite).toMatchObject({ code: 'abdomen-left' });

    // Adding a member site appends it to the rotation without displacing the suggestion start.
    const added = await sites.add(home, 'Panturrilha esquerda');
    if (added.status !== 'ok') throw new Error('expected the site');
    expect((await todayDose(home)).suggestedSite).toMatchObject({ code: 'abdomen-left' });

    // The member's own site anchors the rotation too: the sequence wraps to the start (a
    // broken wrap would answer no site at all). This is the BPC product, so the TB doses below
    // prove the anchor is per product.
    const personal = (await sites.list(home)).find((site) => site.id === added.value.id);
    if (!personal) throw new Error('expected the personal site');
    await expect(sites.confirmDose(home, bpc.id, personal.id)).resolves.toMatchObject({ status: 'ok' });
    const wrapped = (await sites.today(home)).doses.find((dose) => dose.id === bpcLater.id);
    if (!wrapped) throw new Error('expected the later dose');
    expect(wrapped.suggestedSite?.code).toBe('abdomen-left');

    // The added site is part of the rotation: after the last system site it is the next
    // suggestion — for the TB product only; the BPC dose stays wrapped at the start.
    const gluteRight = (await sites.list(home)).find((site) => site.code === 'glute-right');
    if (!gluteRight) throw new Error('expected the glute-right site');
    await expect(sites.confirmDose(home, tb.id, gluteRight.id))
      .resolves.toMatchObject({ status: 'ok', value: { state: 'taken' } });
    const dosesAfter = await sites.today(home);
    const tbNext = dosesAfter.doses.find((dose) => dose.dueTime === '22:00' && dose.name === 'TB-500');
    if (!tbNext) throw new Error('expected the next dose');
    expect(tbNext.suggestedSite?.code).toBe(added.value.code);
    const bpcWrapped = dosesAfter.doses.find((dose) => dose.id === bpcLater.id);
    if (!bpcWrapped) throw new Error('expected the later dose');
    expect(bpcWrapped.suggestedSite?.code).toBe('abdomen-left');

    // The person may ignore the suggestion (FR-022): a plain confirmation records no site.
    await expect(sites.confirmDose(home, bpcLater.id, null))
      .resolves.toMatchObject({ status: 'ok', value: { state: 'taken' } });
    const [entries] = await database.query(
      `SELECT site_id AS "siteId" FROM usage_logs
        WHERE group_id = :groupId AND kind = 'dose' ORDER BY occurred_at`,
      { replacements: { groupId: home.groupId } },
    ) as [{ siteId: string | null }[], unknown];
    expect(entries).toHaveLength(3);
    expect(entries.at(-1)).toEqual({ siteId: null });
  });

  it('refuses a site outside the member rotation and never another member\'s site', async () => {
    await vial('bpc-157');
    const dose = await todayDose(home);
    const owned = await sites.add(sibling, 'Panturrilha esquerda');
    if (owned.status !== 'ok') throw new Error('expected the sibling site');
    // The personal site of another member is not part of this member's rotation.
    await expect(sites.confirmDose(home, dose.id, owned.value.id))
      .resolves.toEqual({ status: 'refused', code: 'site_unknown' });
    await expect(sites.confirmDose(home, dose.id, '00000000-0000-4000-8000-0000000000ff'))
      .resolves.toEqual({ status: 'refused', code: 'site_unknown' });
    // The refusal leaves the dose pending and records nothing.
    await expect(schedule.today(home)).resolves.toMatchObject({
      doses: [{ id: dose.id, state: 'pending' }],
    });
    const [rows] = await database.query(
      `SELECT count(*)::int AS count FROM usage_logs
        WHERE group_id = :groupId AND kind = 'dose'`,
      { replacements: { groupId: home.groupId } },
    ) as [{ count: number }[], unknown];
    expect(rows[0]!.count).toBe(0);
  });

  it('001/FR-039 AC-039.1 records one site on the whole shot and advances every product of it', async () => {
    await vial('bpc-157', ['21:00', '22:00']);
    await vial('tb-500', ['21:00', '22:00']);
    const day = await sites.today(home);
    const bpc = day.doses.find((dose) => dose.dueTime === '21:00' && dose.name === 'BPC-157');
    const tb = day.doses.find((dose) => dose.dueTime === '21:00' && dose.name === 'TB-500');
    const gluteLeft = (await sites.list(home)).find((site) => site.code === 'glute-left');
    if (!bpc || !tb || !gluteLeft) throw new Error('expected the doses and the site');

    const confirmed = await sites.confirmCombined(home, [bpc.id, tb.id], gluteLeft.id, ' Shot da manhã ');
    expect(confirmed).toMatchObject({ status: 'ok' });
    const [first, second] = (confirmed as { value: { injectionGroupId: string | null }[] }).value;
    expect(first!.injectionGroupId).not.toBeNull();
    expect(second!.injectionGroupId).toBe(first!.injectionGroupId);

    // One site on every entry of the shot, and the shot's own row names it too.
    const [entries] = await database.query(
      `SELECT site_id AS "siteId" FROM usage_logs
        WHERE group_id = :groupId AND kind = 'dose' ORDER BY occurred_at`,
      { replacements: { groupId: home.groupId } },
    ) as [{ siteId: string | null }[], unknown];
    expect(entries).toEqual([{ siteId: gluteLeft.id }, { siteId: gluteLeft.id }]);
    const [groups] = await database.query(
      'SELECT site_id AS "siteId" FROM injection_groups',
    ) as [{ siteId: string | null }[], unknown];
    expect(groups).toEqual([{ siteId: gluteLeft.id }]);

    // The rotation advances per product: both products' next doses suggest the site that
    // follows glute-left in the sequence (001/FR-022).
    const next = (await sites.today(home)).doses.filter((dose) => dose.dueTime === '22:00');
    const sequence = await sites.list(home);
    const afterGluteLeft = sequence[sequence.findIndex((site) => site.id === gluteLeft.id) + 1];
    expect(next.map((dose) => dose.suggestedSite?.id))
      .toEqual([afterGluteLeft?.id, afterGluteLeft?.id]);

    // A site outside the member's rotation refuses the shot and records nothing.
    const owned = await sites.add(sibling, 'Panturrilha esquerda');
    if (owned.status !== 'ok') throw new Error('expected the sibling site');
    const bpcNext = next.find((dose) => dose.name === 'BPC-157');
    const tbNext = next.find((dose) => dose.name === 'TB-500');
    if (!bpcNext || !tbNext) throw new Error('expected the next doses');
    await expect(sites.confirmCombined(home, [bpcNext.id, tbNext.id], owned.value.id, null))
      .resolves.toEqual({ status: 'refused', code: 'site_unknown' });
    const refused = await sites.today(home);
    expect(refused.doses.filter((dose) => dose.state === 'pending')).toHaveLength(2);
    expect(refused.doses.filter((dose) => dose.state === 'taken')).toHaveLength(2);
  });
});
