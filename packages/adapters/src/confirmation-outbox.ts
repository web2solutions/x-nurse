import { randomUUID } from 'node:crypto';
import type CustomerConnection from './customer-connection';

function requireTokenLink(link: string): void {
  if (!link.includes('token=')) {
    throw new Error('Confirmation link is missing');
  }
}

export default class ConfirmationOutbox {
  private readonly connection: CustomerConnection;

  constructor(connection: CustomerConnection) {
    this.connection = connection;
  }

  async sendConfirmation(to: string, link: string): Promise<void> {
    requireTokenLink(link);
    await this.record(to, 'confirmation');
  }

  async sendRecovery(to: string, link: string): Promise<void> {
    requireTokenLink(link);
    await this.record(to, 'recovery');
  }

  private async record(recipient: string, kind: string): Promise<void> {
    await this.connection.work(null, (transaction) => this.connection.query(
      `INSERT INTO mail_outbox (id, recipient, kind, created_at)
       VALUES (:id, :recipient, :kind, :createdAt)`,
      {
        id: randomUUID(),
        recipient,
        kind,
        createdAt: new Date(),
      },
      transaction,
    ));
  }
}
