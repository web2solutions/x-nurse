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
    } finally {
      await database.close();
    }
  });
});
