import { describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { dryRunDatabase } from './dry-run-database';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAttendanceStore from './postgres-attendance-store';

const groupId = '11111111-1111-4111-8111-111111111111';
const professionalId = '22222222-2222-4222-8222-222222222222';
const patientId = '33333333-3333-4333-8333-333333333333';

describe('attendance store (023/FR-015)', () => {
  it('keeps recording off until both parties consent, then seals it', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await database.query(
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { replacements: { groupId } },
      );
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES
           (:professionalId, :groupId, 'pro@example.com', 'America/Sao_Paulo', now()),
           (:patientId, :groupId, 'pac@example.com', 'America/Sao_Paulo', now())`,
        { replacements: { professionalId, patientId, groupId } },
      );
      const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
      const store = new PostgresAttendanceStore(database, vault);
      expect(await store.isProfessional(professionalId)).toBe(false);
      expect(await store.grantProfessional(professionalId)).toBe(true);
      expect(await store.isProfessional(professionalId)).toBe(true);
      expect(await store.grantProfessional(randomUUID())).toBe(false);

      const id = randomUUID();
      await store.create({
        id,
        professionalAccountId: professionalId,
        patientAccountId: patientId,
      });
      expect(await store.read(professionalId, randomUUID())).toBeNull();
      expect(await store.consent(professionalId, randomUUID())).toBeNull();
      expect(await store.saveRecording(professionalId, id, 'dGVzdGU=')).toBe(false);

      const one = await store.consent(professionalId, id);
      expect(one?.professionalConsent).toBe(true);
      expect(one?.patientConsent).toBe(false);
      expect(await store.saveRecording(professionalId, id, 'dGVzdGU=')).toBe(false);

      await store.consent(patientId, id);
      await store.addSignal(professionalId, id, {
        id: randomUUID(),
        senderAccountId: professionalId,
        kind: 'offer',
        payload: '{"type":"offer"}',
      });
      expect(await store.signals(patientId, id)).toHaveLength(1);
      expect(await store.saveRecording(professionalId, id, 'dGVzdGU=')).toBe(true);
      expect((await store.read(patientId, id))?.recordingStored).toBe(true);
      expect((await store.release(professionalId, id))).toBeNull();
      expect((await store.release(patientId, id))?.recordReleased).toBe(true);
    } finally {
      await database.close();
    }
  });

  it('opens attendance for a spec 021 professional and hides the member id', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const grantId = '55555555-5555-4555-8555-555555555555';
    const accountProfessional = '66666666-6666-4666-8666-666666666666';
    try {
      await database.query(
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { replacements: { groupId } },
      );
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:patientId, :groupId, 'pac@example.com', 'America/Sao_Paulo', now())`,
        { replacements: { patientId, groupId } },
      );
      await database.query(
        `INSERT INTO professional_accounts
           (id, email, name, council, region, registration, status, created_at)
         VALUES
           (:accountProfessional, 'nutri@example.com', 'Clara', 'CRN', '3', '12345',
            'approved', now())`,
        { replacements: { accountProfessional } },
      );
      await database.query(
        `INSERT INTO nutrition_grants (
           id, account_id, member_name, sections, period_days, token_hash, invite_expires_at,
           professional_id, professional_name, council, region, registration,
           accepted_at, confirmed_at, expires_at
         ) VALUES (
           :grantId, :patientId, 'Paciente', ARRAY['diary']::text[], 30, :tokenHash,
           now() + interval '1 day', :accountProfessional, 'Clara', 'CRN', '3', '12345',
           now(), now(), now() + interval '30 day'
         )`,
        {
          replacements: {
            grantId, patientId, accountProfessional, tokenHash: 'a'.repeat(64),
          },
        },
      );
      const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
      const store = new PostgresAttendanceStore(database, vault);
      const id = randomUUID();
      expect(await store.createForProfessional(accountProfessional, randomUUID(), id))
        .toBe(false);
      expect(await store.createForProfessional(accountProfessional, grantId, id)).toBe(true);
      const opened = await store.readForProfessional(accountProfessional, id);
      expect(opened?.grantId).toBe(grantId);
      expect(opened?.patientAccountId).toBe(patientId);
      expect(await store.readForProfessional(randomUUID(), id)).toBeNull();
      expect((await store.read(patientId, id))?.grantId).toBe(grantId);
      expect(await store.listForPatient(patientId)).toHaveLength(1);
      expect(await store.saveRecordingForProfessional(accountProfessional, id, 'dGVzdGU='))
        .toBe(false);
      await store.consentForProfessional(accountProfessional, id);
      await store.consent(patientId, id);
      await store.addSignalForProfessional(accountProfessional, id, {
        id: randomUUID(),
        senderAccountId: accountProfessional,
        kind: 'offer',
        payload: '{"type":"offer"}',
      });
      expect(await store.signals(patientId, id)).toHaveLength(1);
      expect(await store.signalsForProfessional(accountProfessional, id)).toHaveLength(1);
      expect(await store.saveRecordingForProfessional(accountProfessional, id, 'dGVzdGU='))
        .toBe(true);
      expect((await store.deleteRecording(patientId, id))?.recordingStored).toBe(false);
      expect(await store.deleteRecording(accountProfessional, id)).toBeNull();
    } finally {
      await database.close();
    }
  });

  it('refuses attendance when the operator has not checked the registration', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const grantId = '55555555-5555-4555-8555-555555555555';
    const accountProfessional = '66666666-6666-4666-8666-666666666666';
    try {
      await database.query(
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { replacements: { groupId } },
      );
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:patientId, :groupId, 'pac@example.com', 'America/Sao_Paulo', now())`,
        { replacements: { patientId, groupId } },
      );
      await database.query(
        `INSERT INTO professional_accounts
           (id, email, name, council, region, registration, status, created_at)
         VALUES
           (:accountProfessional, 'nutri@example.com', 'Clara', 'CRN', '3', '12345',
            'pending', now())`,
        { replacements: { accountProfessional } },
      );
      await database.query(
        `INSERT INTO nutrition_grants (
           id, account_id, member_name, sections, period_days, token_hash, invite_expires_at,
           professional_id, professional_name, council, region, registration,
           accepted_at, confirmed_at, expires_at
         ) VALUES (
           :grantId, :patientId, 'Paciente', ARRAY['diary']::text[], 30, :tokenHash,
           now() + interval '1 day', :accountProfessional, 'Clara', 'CRN', '3', '12345',
           now(), now(), now() + interval '30 day'
         )`,
        {
          replacements: {
            grantId, patientId, accountProfessional, tokenHash: 'a'.repeat(64),
          },
        },
      );
      const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
      const store = new PostgresAttendanceStore(database, vault);
      expect(await store.createForProfessional(accountProfessional, grantId, randomUUID()))
        .toBe(false);
    } finally {
      await database.close();
    }
  });

  it('lets an operator open a kyc session and removes it with the patient account', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const operatorId = '77777777-7777-4777-8777-777777777777';
    try {
      await database.query(
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { replacements: { groupId } },
      );
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:patientId, :groupId, 'pac@example.com', 'America/Sao_Paulo', now())`,
        { replacements: { patientId, groupId } },
      );
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:operatorId, 'op@example.com', 'hash', ARRAY['support']::text[])`,
        { replacements: { operatorId } },
      );
      const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
      const store = new PostgresAttendanceStore(database, vault);
      const id = randomUUID();
      expect(await store.createForOperator(operatorId, randomUUID(), 'kyc', id)).toBe(false);
      expect(await store.createForOperator(operatorId, patientId, 'kyc', id)).toBe(true);
      expect((await store.read(patientId, id))?.purpose).toBe('kyc');
      expect((await store.listForPatient(patientId))[0]?.id).toBe(id);
      expect(await store.consentForOperator(operatorId, randomUUID())).toBeNull();
      expect(await store.saveRecordingForOperator(operatorId, id, 'dGVzdGU=')).toBe(false);
      await store.consentForOperator(operatorId, id);
      await store.consent(patientId, id);
      await store.addSignalForOperator(operatorId, id, {
        id: randomUUID(),
        senderAccountId: operatorId,
        kind: 'offer',
        payload: '{"type":"offer"}',
      });
      expect(await store.signalsForOperator(operatorId, id)).toHaveLength(1);
      expect(await store.signals(patientId, id)).toHaveLength(1);
      expect(await store.saveRecordingForOperator(operatorId, id, 'dGVzdGU=')).toBe(true);
      await database.query(
        'DELETE FROM accounts WHERE id = :patientId',
        { replacements: { patientId } },
      );
      const [left] = await database.query(
        'SELECT id FROM attendances WHERE id = :id',
        { replacements: { id } },
      ) as [{ id: string }[], unknown];
      expect(left).toEqual([]);
    } finally {
      await database.close();
    }
  });

  it('refuses the next professional read and recording after suspension, grant end, or expiry (021/FR-021, FR-025)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const grantId = '55555555-5555-4555-8555-555555555555';
    const accountProfessional = '66666666-6666-4666-8666-666666666666';
    try {
      await database.query(
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { replacements: { groupId } },
      );
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:patientId, :groupId, 'pac@example.com', 'America/Sao_Paulo', now())`,
        { replacements: { patientId, groupId } },
      );
      await database.query(
        `INSERT INTO professional_accounts
           (id, email, name, council, region, registration, status, created_at)
         VALUES
           (:accountProfessional, 'nutri@example.com', 'Clara', 'CRN', '3', '12345',
            'approved', now())`,
        { replacements: { accountProfessional } },
      );
      await database.query(
        `INSERT INTO nutrition_grants (
           id, account_id, member_name, sections, period_days, token_hash, invite_expires_at,
           professional_id, professional_name, council, region, registration,
           accepted_at, confirmed_at, expires_at
         ) VALUES (
           :grantId, :patientId, 'Paciente', ARRAY['diary']::text[], 30, :tokenHash,
           now() + interval '1 day', :accountProfessional, 'Clara', 'CRN', '3', '12345',
           now(), now(), now() + interval '30 day'
         )`,
        {
          replacements: {
            grantId, patientId, accountProfessional, tokenHash: 'a'.repeat(64),
          },
        },
      );
      const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
      const store = new PostgresAttendanceStore(database, vault);
      const id = randomUUID();
      expect(await store.createForProfessional(accountProfessional, grantId, id)).toBe(true);
      await store.consentForProfessional(accountProfessional, id);
      await store.consent(patientId, id);
      expect(await store.saveRecordingForProfessional(accountProfessional, id, 'dGVzdGU='))
        .toBe(true);
      const sealed = async () => {
        const [rows] = await database.query(
          'SELECT recording_sealed FROM attendances WHERE id = :id',
          { replacements: { id } },
        );
        return (rows as { recording_sealed: string | null }[])[0]?.recording_sealed ?? null;
      };
      const kept = await sealed();
      expect(kept).not.toBeNull();

      const refused = async () => {
        expect(await store.readForProfessional(accountProfessional, id)).toBeNull();
        expect(await store.saveRecordingForProfessional(accountProfessional, id, 'bmV3cmVj'))
          .toBe(false);
        expect(await sealed()).toBe(kept);
        expect((await store.read(patientId, id))?.recordingStored).toBe(true);
      };

      await database.query(
        "UPDATE professional_accounts SET status = 'suspended' WHERE id = :accountProfessional",
        { replacements: { accountProfessional } },
      );
      await refused();

      await database.query(
        "UPDATE professional_accounts SET status = 'approved' WHERE id = :accountProfessional",
        { replacements: { accountProfessional } },
      );
      expect(await store.readForProfessional(accountProfessional, id)).not.toBeNull();

      await database.query(
        'UPDATE nutrition_grants SET ended_at = now() WHERE id = :grantId',
        { replacements: { grantId } },
      );
      await refused();

      await database.query(
        `UPDATE nutrition_grants
         SET ended_at = NULL, expires_at = now() - interval '1 minute'
         WHERE id = :grantId`,
        { replacements: { grantId } },
      );
      await refused();
    } finally {
      await database.close();
    }
  });
});
