import pg from 'pg';
import { db } from './training-support';

type Identity = { account: string; group_id: string; member: string };

// 034/T-005. Only fixture identity lookup runs as owner. Read through the API login and RLS.
export async function identity(email: string): Promise<Identity> {
  const owner = await db();
  try {
    const { rows } = await owner.query<Identity>(`SELECT a.id AS account, m.group_id, m.id AS member FROM members m
       JOIN accounts a ON a.id=m.account_id WHERE a.email=$1`, [email]);
    if (rows.length !== 1 || !rows[0]) throw new Error('Missing unique test member');
    return rows[0];
  } finally {
    await owner.end();
  }
}

export async function projection(reader: Identity, target = reader.member) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query('SET LOCAL ROLE app_customer');
    await client.query(
      "SELECT set_config('app.account_id', $1, true), set_config('app.group_id', $2, true)",
      [reader.account, reader.group_id],
    );
    const { rows } = await client.query<{ sealed: string }>('SELECT sealed FROM lake_member_projection WHERE member_id=$1', [target]);
    return rows;
  } finally {
    await client.end();
  }
}
