import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import { type CustomerContext, GroupSettingsEditor } from '@x-nurse/application';
import { migrateUp, migrationsDirectory } from './migrate';
import { dryRunDatabase } from './dry-run-database';
import PostgresGroupStore from './postgres-group-store';

const home: CustomerContext = {
  accountId: '00000000-0000-4000-8000-00000000000a',
  groupId: '11111111-1111-4111-8111-111111111111',
  timeZone: 'UTC',
  confirmationMode: 'manual',
  memberId: '00000000-0000-4000-8000-0000000000b1',
  role: 'owner',
};
const other: CustomerContext = {
  ...home,
  groupId: '22222222-2222-4222-8222-222222222222',
  memberId: '00000000-0000-4000-8000-0000000000b2',
};

describe('group settings on Postgres (XNU-81, 001/FR-003, decision 0010)', () => {
  let database: Sequelize;
  let editor: GroupSettingsEditor;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    // The group row sign-up writes, inserted by the migration owner as test setup.
    await database.query(`INSERT INTO groups (id, group_id, time_zone)
      VALUES ('${home.groupId}', '${home.groupId}', 'America/Sao_Paulo')`);
    editor = new GroupSettingsEditor(new PostgresGroupStore(database));
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('reads and changes the name, time zone, and mode of the caller group only', async () => {
    await expect(editor.read(home)).resolves.toEqual({
      status: 'ok', value: { name: '', timeZone: 'America/Sao_Paulo', confirmationMode: 'manual' },
    });
    await expect(editor.change(home, {
      name: '  Casa  ', timeZone: 'Pacific/Kiritimati', confirmationMode: 'assume',
    })).resolves.toEqual({
      status: 'ok', value: { name: 'Casa', timeZone: 'Pacific/Kiritimati', confirmationMode: 'assume' },
    });
    await expect(editor.read(home)).resolves.toMatchObject({
      value: { name: 'Casa', timeZone: 'Pacific/Kiritimati', confirmationMode: 'assume' },
    });

    await expect(editor.change(home, {
      name: 'x'.repeat(81), timeZone: 'Mars/Olympus', confirmationMode: 'manual',
    })).resolves.toEqual({ status: 'invalid', fields: ['name', 'timeZone'] });

    // Row-level security hides another group's row.
    await expect(editor.read(other)).resolves.toEqual({ status: 'not_found' });
    await expect(editor.change(other, {
      name: 'x', timeZone: 'UTC', confirmationMode: 'manual',
    })).resolves.toEqual({ status: 'not_found' });
  });
});
