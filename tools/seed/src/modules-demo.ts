import { deflateSync } from 'node:zlib';
import type { CustomerContext } from '@x-nurse/application';
import {
  DoseSchedule, OrderDesk, ProtocolDesk, SharingDesk,
} from '@x-nurse/application';
import {
  HealthFieldVault, PostgresAuthStore, PostgresCatalogStore, PostgresFileStore,
  PostgresInventoryStore, PostgresLabStore, PostgresOrderStore, PostgresProgressStore,
  PostgresScheduleStore, PostgresSharingStore, RandomTokens, SystemClock, UuidSource,
} from '@x-nurse/adapters';
import { requireSeedStep } from './usage-demo.ts';

type Database = ConstructorParameters<typeof PostgresAuthStore>[0];

export type ModulesReport = {
  protocols: number;
  doses: number;
  weights: number;
  photos: number;
  labs: number;
  orders: number;
  links: number;
  skipped?: string;
};

const empty: ModulesReport = {
  protocols: 0, doses: 0, weights: 0, photos: 0, labs: 0, orders: 0, links: 0,
};

const zone = 'America/Sao_Paulo';

const day = (offset: number): string => new Date(Date.now() + offset * 86_400_000)
  .toLocaleDateString('en-CA', { timeZone: zone });

/* eslint-disable no-bitwise -- PNG CRC-32 is defined over bit operations. */
const crcTable: number[] = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xED_B8_83_20 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

const crc32 = (bytes: Buffer): number => {
  let crc = 0xFF_FF_FF_FF;
  bytes.forEach((byte) => {
    crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xFF]!;
  });
  return (crc ^ 0xFF_FF_FF_FF) >>> 0;
};
/* eslint-enable no-bitwise */

/** A solid-color PNG, so the demo photos are real files a browser renders. */
function solidPng(size: number, red: number, green: number, blue: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const head = Buffer.from(type, 'ascii');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head, data])));
    return Buffer.concat([length, head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor
  const scanline = Buffer.alloc(1 + size * 3);
  for (let x = 0; x < size; x += 1) {
    scanline[1 + x * 3] = red;
    scanline[2 + x * 3] = green;
    scanline[3 + x * 3] = blue;
  }
  const raw = Buffer.concat(Array.from({ length: size }, () => scanline));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The smallest PDF a reader still opens, standing in for an exam file. */
const demoPdf = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]'
  + '/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 120]/Contents 4 0 R'
  + '/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 60>>stream\nBT /F1 12 Tf 20 60 Td'
  + ' (Exame de demonstracao do seed) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1'
  + '/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n',
  'utf8',
);

/**
 * Demo data of the five modules of 012, on the group of cliente@x-nurse.test: a protocol with
 * detail, an adjustment, and 30 days of doses; weight records with photos; lab results; orders
 * in every state; a protocol link and a calendar token. Production never creates them. Each
 * block checks its own marker, so a second run changes nothing.
 */
export default class ModulesDemo {
  readonly #clock = new SystemClock();

  readonly #ids = new UuidSource();

  async apply(
    database: Database,
    owner: Database | null,
    env: Record<string, string | undefined>,
  ): Promise<ModulesReport> {
    if (env.APP_ENV === 'production' || env.NODE_ENV === 'production') {
      return { ...empty, skipped: 'production' };
    }
    if (!owner) {
      return { ...empty, skipped: 'owner' };
    }
    const account = await new PostgresAuthStore(database)
      .findAccountByEmail('cliente@x-nurse.test');
    if (!account?.emailConfirmedAt || account.memberId === null) {
      return { ...empty, skipped: 'account' };
    }
    const vault = new HealthFieldVault(ModulesDemo.#keys(env.HEALTH_FIELD_KEYS ?? ''));
    const customer: CustomerContext = {
      accountId: account.id,
      groupId: account.groupId,
      timeZone: account.timeZone,
      confirmationMode: account.confirmationMode,
      memberId: account.memberId,
      role: account.memberRole ?? 'owner',
    };
    const protocols = await this.#protocols(database, owner, vault, customer);
    const progress = await this.#progress(database, vault, customer);
    const labs = await this.#labs(database, vault, customer);
    const orders = await this.#orders(database, owner, customer);
    const links = await this.#sharing(database, vault, customer, protocols.protocolId);
    return {
      ...empty,
      protocols: protocols.count,
      doses: protocols.doses,
      weights: progress.weights,
      photos: progress.photos,
      labs,
      orders,
      links,
    };
  }

  /**
   * Two protocols with detail, one adjustment, and 30 days of dose history (012/FR-001..004).
   * The usage demo may already have created protocols; then the first two are enriched instead,
   * and the adjustment row is the block's marker.
   */
  async #protocols(
    database: Database,
    owner: Database,
    vault: HealthFieldVault,
    customer: CustomerContext,
  ): Promise<{ protocolId: string | null; count: number; doses: number }> {
    const scheduleStore = new PostgresScheduleStore(database, vault);
    const inventoryStore = new PostgresInventoryStore(database);
    const existing = await scheduleStore.protocols(customer.groupId);
    const [keptA, keptB] = existing;
    // The block marker is THIS demo's adjustment, not any adjustment: the 011 usage demo adds
    // its own titration rows to the protocols it creates.
    const marker = keptA ? await scheduleStore.adjustments(customer.groupId, keptA.id) : [];
    if (marker.some((adjustment) => adjustment.note === 'Tolerância boa na segunda semana.')) {
      return { protocolId: keptA?.id ?? null, count: 0, doses: 0 };
    }
    if (keptA) {
      const doses = await this.#history(owner, scheduleStore, inventoryStore, customer, {
        protocolId: keptA.id,
        itemId: keptA.itemId,
        otherProtocolId: keptB?.id ?? null,
        otherItemId: keptB?.itemId ?? null,
      });
      return { protocolId: keptA.id, count: 0, doses };
    }
    const catalog = new PostgresCatalogStore(database).publicView();
    const items = await inventoryStore.items(customer.groupId, false);
    const itemOf = async (slug: string) => {
      const product = await catalog.publishedProduct(slug);
      return items.find((item) => item.productId === product?.id) ?? null;
    };
    const bpc = await itemOf('bpc-157');
    const testosterone = await itemOf('testosterone');
    requireSeedStep(bpc !== null && testosterone !== null, 'seed: module demo stock is missing.');
    const schedule = new DoseSchedule(
      scheduleStore,
      inventoryStore,
      this.#clock,
      this.#ids,
      scheduleStore,
    );
    const createdA = await schedule.create(customer, {
      itemId: bpc.id,
      doseMg: 0.5,
      frequency: 'daily',
      times: ['08:00'],
      state: 'active',
    });
    requireSeedStep(createdA.status === 'ok', 'seed: module demo protocol A was not created.');
    const createdB = await schedule.create(customer, {
      itemId: testosterone.id,
      doseMg: 250,
      frequency: 'weekly',
      weekday: 1,
      weekdays: [1],
      times: ['09:00'],
      state: 'active',
    });
    requireSeedStep(createdB.status === 'ok', 'seed: module demo protocol B was not created.');
    const doses = await this.#history(owner, scheduleStore, inventoryStore, customer, {
      protocolId: createdA.value.id,
      itemId: bpc.id,
      otherProtocolId: createdB.value.id,
      otherItemId: testosterone.id,
    });
    return { protocolId: createdA.value.id, count: 2, doses };
  }

  /** Detail, one adjustment, and 30 days of dose history on two existing protocols. */
  async #history(
    owner: Database,
    scheduleStore: PostgresScheduleStore,
    inventoryStore: PostgresInventoryStore,
    customer: CustomerContext,
    target: {
      protocolId: string;
      itemId: string;
      otherProtocolId: string | null;
      otherItemId: string | null;
    },
  ): Promise<number> {
    await owner.query(
      'UPDATE protocols SET started_on = CAST(:day AS date) WHERE id = :id',
      { replacements: { day: day(-40), id: target.protocolId } },
    );
    if (target.otherProtocolId !== null) {
      await owner.query(
        'UPDATE protocols SET started_on = CAST(:day AS date) WHERE id = :id',
        { replacements: { day: day(-35), id: target.otherProtocolId } },
      );
    }
    const desk = new ProtocolDesk(scheduleStore, inventoryStore, this.#clock);
    const detail = await desk.updateDetail(customer, target.protocolId, {
      description: 'Recuperação pós-treino, ciclo de oito semanas.',
      notes: 'Guardar o frasco na geladeira; revisar a dose na sexta semana.',
      plannedEnd: day(+16),
    });
    requireSeedStep(detail.status === 'ok', 'seed: module demo detail was not saved.');
    await scheduleStore.insertAdjustment(customer.groupId, {
      id: this.#ids.next(),
      protocolId: target.protocolId,
      previousDoseMg: 0.25,
      newDoseMg: 0.5,
      previousFrequency: null,
      newFrequency: null,
      reason: 'titration_up',
      note: 'Tolerância boa na segunda semana.',
      effectiveOn: day(-14),
    });
    // 29 past days of the daily protocol, 0,25 mg before the adjustment and 0,5 after; one day
    // in six was skipped. Today's dose stays pending, as the schedule created it.
    const [taken] = await owner.query(
      `INSERT INTO scheduled_doses (id, group_id, state, protocol_id, item_id, due_on, due_time,
         dose_mg, decided_at, origin)
       SELECT gen_random_uuid(), :groupId,
              CASE WHEN n % 6 = 5 THEN 'rejected' ELSE 'taken' END,
              :protocolId, :itemId, CAST(:startDay AS date) + n, '08:00',
              CASE WHEN n < 15 THEN 0.25 ELSE 0.5 END,
              (CAST(:startDay AS date) + n)::timestamptz + interval '8 hours', 'manual'
         FROM generate_series(0, 28) AS n
       ON CONFLICT (protocol_id, due_on, due_time) WHERE protocol_id IS NOT NULL DO NOTHING
       RETURNING id`,
      {
        replacements: {
          groupId: customer.groupId,
          protocolId: target.protocolId,
          itemId: target.itemId,
          startDay: day(-29),
        },
      },
    );
    let weeklyCount = 0;
    if (target.otherProtocolId !== null && target.otherItemId !== null) {
      const [weekly] = await owner.query(
        `INSERT INTO scheduled_doses (id, group_id, state, protocol_id, item_id, due_on, due_time,
           dose_mg, decided_at, origin)
         SELECT gen_random_uuid(), :groupId, 'taken', :protocolId, :itemId,
                CAST(:startDay AS date) + n, '09:00', 250,
                (CAST(:startDay AS date) + n)::timestamptz + interval '9 hours', 'manual'
           FROM generate_series(0, 27) AS n
          WHERE extract(dow from CAST(:startDay AS date) + n) = 1
         ON CONFLICT (protocol_id, due_on, due_time) WHERE protocol_id IS NOT NULL DO NOTHING
         RETURNING id`,
        {
          replacements: {
            groupId: customer.groupId,
            protocolId: target.otherProtocolId,
            itemId: target.otherItemId,
            startDay: day(-28),
          },
        },
      );
      weeklyCount = (weekly as unknown[]).length;
    }
    return (taken as unknown[]).length + weeklyCount;
  }

  /** Eight weekly weight records and two photos of the last one (012/FR-010, FR-011). */
  async #progress(
    database: Database,
    vault: HealthFieldVault,
    customer: CustomerContext,
  ): Promise<{ weights: number; photos: number }> {
    const store = new PostgresProgressStore(database, vault);
    if ((await store.weights(customer.groupId, customer.memberId)).length > 0) {
      return { weights: 0, photos: 0 };
    }
    const { memberId } = customer;
    const notes: Record<number, string> = {
      2: 'Semana de viagem, peso oscilou.',
      6: 'Retomada da rotina.',
    };
    await Array.from({ length: 8 }, (_, index) => index).reduce(async (previous, index) => {
      await previous;
      await store.upsertWeight(
        customer.groupId,
        memberId,
        day(-49 + index * 7),
        Math.round((64 - index * 0.4) * 10) / 10,
        notes[index] ?? null,
        this.#clock.now(),
      );
    }, Promise.resolve());
    const files = new PostgresFileStore(database, vault);
    const frontFile = this.#ids.next();
    const sideFile = this.#ids.next();
    await files.saveFile(customer.groupId, {
      id: frontFile,
      kind: 'progress_photo',
      contentType: 'image/png',
      bytes: solidPng(320, 46, 64, 96),
    });
    await files.saveFile(customer.groupId, {
      id: sideFile,
      kind: 'progress_photo',
      contentType: 'image/png',
      bytes: solidPng(320, 72, 84, 112),
    });
    const latest = day(0);
    await store.upsertWeight(customer.groupId, memberId, latest, 61.2, 'Peso de hoje.', this.#clock.now());
    await store.upsertPhoto(customer.groupId, {
      id: this.#ids.next(),
      memberId,
      day: latest,
      angle: 'front',
      note: 'Foto de frente da nona semana.',
      fileId: frontFile,
      createdAt: this.#clock.now(),
    });
    await store.upsertPhoto(customer.groupId, {
      id: this.#ids.next(),
      memberId,
      day: latest,
      angle: 'side',
      note: null,
      fileId: sideFile,
      createdAt: this.#clock.now(),
    });
    return { weights: 9, photos: 2 };
  }

  /** A typed result and a PDF result (012/FR-020). */
  async #labs(
    database: Database,
    vault: HealthFieldVault,
    customer: CustomerContext,
  ): Promise<number> {
    const store = new PostgresLabStore(database, vault);
    if ((await store.results(customer.groupId, customer.memberId)).length > 0) {
      return 0;
    }
    const files = new PostgresFileStore(database, vault);
    const fileId = this.#ids.next();
    await files.saveFile(customer.groupId, {
      id: fileId,
      kind: 'lab_result',
      contentType: 'application/pdf',
      bytes: demoPdf,
    });
    await store.insertResult(
      customer.groupId,
      {
        id: this.#ids.next(),
        memberId: customer.memberId,
        collectedOn: day(-30),
        source: 'pdf',
        origin: 'proposal',
        fileId,
        createdAt: this.#clock.now(),
      },
      [
        {
          analyte: 'Colesterol total', value: '185', unit: 'mg/dL', position: 0,
        },
        {
          analyte: 'HDL', value: '52', unit: 'mg/dL', position: 1,
        },
        {
          analyte: 'LDL', value: '110', unit: 'mg/dL', position: 2,
        },
      ],
    );
    await store.insertResult(
      customer.groupId,
      {
        id: this.#ids.next(),
        memberId: customer.memberId,
        collectedOn: day(-7),
        source: 'typed',
        origin: 'typed',
        fileId: null,
        createdAt: this.#clock.now(),
      },
      [
        {
          analyte: 'Testosterona total', value: '612', unit: 'ng/dL', position: 0,
        },
        {
          analyte: 'Estradiol', value: '28', unit: 'pg/mL', position: 1,
        },
        {
          analyte: 'Hematócrito', value: '49', unit: '%', position: 2,
        },
      ],
    );
    return 2;
  }

  /** Orders in three states; the received one lands in the inventory (012/FR-030, FR-031). */
  async #orders(
    database: Database,
    owner: Database,
    customer: CustomerContext,
  ): Promise<number> {
    const store = new PostgresOrderStore(database);
    if ((await store.orders(customer.groupId)).length > 0) {
      return 0;
    }
    const desk = new OrderDesk(
      store,
      new PostgresCatalogStore(database).publicView(),
      this.#ids,
      this.#clock,
    );
    const received = await desk.create(customer, {
      orderedOn: day(-40),
      notes: 'Primeiro pedido do ciclo.',
      items: [
        {
          productSlug: 'anavar', quantity: 1, contentMg: 500, costUsd: 58,
        },
        {
          productSlug: 'vitamin-c', quantity: 2, contentMg: 300, costUsd: 9,
        },
      ],
    });
    requireSeedStep(received.status === 'ok', 'seed: module demo order was not created.');
    const done = await desk.setState(customer, received.value.id, 'receive');
    requireSeedStep(done.status === 'ok', 'seed: module demo order was not received.');
    const transit = await desk.create(customer, {
      orderedOn: day(-10),
      notes: '',
      items: [{
        productSlug: 'testosterone', quantity: 1, contentMg: 1000, costUsd: 82,
      }],
    });
    requireSeedStep(transit.status === 'ok', 'seed: module demo transit order was not created.');
    await desk.setState(customer, transit.value.id, 'ship');
    const open = await desk.create(customer, {
      orderedOn: day(-2),
      notes: 'Reposição mensal.',
      items: [
        {
          productSlug: 'bpc-157', quantity: 2, contentMg: 5, costUsd: 38,
        },
        {
          productSlug: 'ipamorelin', quantity: 1, contentMg: 5, costUsd: 27,
        },
      ],
    });
    requireSeedStep(open.status === 'ok', 'seed: module demo open order was not created.');
    // A cost on two stocked items, so the spending view mixes orders and inventory (012/FR-032).
    await owner.query(
      `UPDATE inventory_items SET cost_usd = 42
        WHERE id IN (
          SELECT i.id FROM inventory_items i
           JOIN products p ON p.id = i.product_id
          WHERE i.group_id = :groupId AND p.slug IN ('bpc-157', 'testosterone')
        )`,
      { replacements: { groupId: customer.groupId } },
    );
    return 3;
  }

  /** One active protocol link and the calendar token (012/FR-040, FR-041). */
  async #sharing(
    database: Database,
    vault: HealthFieldVault,
    customer: CustomerContext,
    protocolId: string | null,
  ): Promise<number> {
    const store = new PostgresSharingStore(database);
    const desk = new SharingDesk(
      store,
      store,
      new PostgresScheduleStore(database, vault),
      this.#ids,
      new RandomTokens(),
      this.#clock,
    );
    let links = 0;
    if (protocolId !== null && (await store.links(customer.groupId)).length === 0) {
      const link = await desk.shareProtocol(customer, protocolId);
      requireSeedStep(link !== null, 'seed: module demo protocol link was not created.');
      links += 1;
    }
    if ((await store.calendar(customer.groupId)) === null) {
      await desk.ensureCalendar(customer);
      links += 1;
    }
    return links;
  }

  static #keys(raw: string): Record<string, Buffer> {
    const text = raw.trim();
    if (!text) {
      throw new Error('seed: HEALTH_FIELD_KEYS is required to seal the module demo.');
    }
    const keys: Record<string, Buffer> = {};
    text.split(',').forEach((entry) => {
      const separator = entry.lastIndexOf(':');
      keys[entry.slice(0, separator).trim()] = Buffer.from(entry.slice(separator + 1).trim(), 'base64');
    });
    return keys;
  }
}
