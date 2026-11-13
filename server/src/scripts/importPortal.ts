/**
 * Imports registration-portal data into the game database.
 *
 * Usage (from server/):
 *   npm run import:portal -- <teams.json> <users.json>
 *
 * Each file is a JSON array exported from the portal, in the portal's shape:
 *   teams.json -> TeamRegistration[]  (id, status, teamName, eventId, leaderUserId,
 *                                      inviteCode, memberIds, paid, responses, createdAt, updatedAt)
 *   users.json -> UserRegistration[]  (same fields as the portal schema, plus `email`)
 *
 * Rows are upserted by id, so the script can be re-run to pick up late registrations.
 */
import 'dotenv/config';
import fs from 'node:fs';
import { pool, initPostgres } from '../db/postgres.js';

type Json = Record<string, any>;

function readArray(file: string): Json[] {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data)) throw new Error(`${file} must contain a JSON array.`);
  return data;
}

/** Empty strings (e.g. paidAt before payment) become NULL. */
const ts = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);

function requireFields(row: Json, fields: string[], file: string, index: number): void {
  const missing = fields.filter((f) => row[f] === undefined || row[f] === null);
  if (missing.length) throw new Error(`${file}[${index}] is missing: ${missing.join(', ')}`);
}

async function main(): Promise<void> {
  const [teamsFile, usersFile] = process.argv.slice(2);
  if (!teamsFile || !usersFile) {
    console.error('Usage: npm run import:portal -- <teams.json> <users.json>');
    process.exit(1);
  }

  const teams = readArray(teamsFile);
  const users = readArray(usersFile);
  teams.forEach((t, i) => requireFields(t, ['id', 'teamName', 'eventId', 'memberIds'], teamsFile, i));
  users.forEach((u, i) => requireFields(u, ['id', 'eventId', 'userId', 'email'], usersFile, i));

  await initPostgres(); // makes sure the portal tables exist
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const t of teams) {
      await client.query(
        `INSERT INTO portal_team_registrations
           (id, status, team_name, event_id, leader_user_id, invite_code, member_ids, paid, responses, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status, team_name = EXCLUDED.team_name, event_id = EXCLUDED.event_id,
           leader_user_id = EXCLUDED.leader_user_id, invite_code = EXCLUDED.invite_code,
           member_ids = EXCLUDED.member_ids, paid = EXCLUDED.paid, responses = EXCLUDED.responses,
           created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at`,
        [
          t.id, t.status ?? '', t.teamName, t.eventId, t.leaderUserId ?? '', t.inviteCode ?? '',
          t.memberIds, !!t.paid, JSON.stringify(t.responses ?? []), ts(t.createdAt), ts(t.updatedAt),
        ]
      );
    }

    for (const u of users) {
      await client.query(
        `INSERT INTO portal_user_registrations
           (id, status, checking_status, event_id, user_id, email, team_id, team_invite_code,
            payment_status, payment_amount, paid_at, registered_at, responses)
         VALUES ($1, $2, $3, $4, $5, LOWER($6), $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status, checking_status = EXCLUDED.checking_status, event_id = EXCLUDED.event_id,
           user_id = EXCLUDED.user_id, email = EXCLUDED.email, team_id = EXCLUDED.team_id,
           team_invite_code = EXCLUDED.team_invite_code, payment_status = EXCLUDED.payment_status,
           payment_amount = EXCLUDED.payment_amount, paid_at = EXCLUDED.paid_at,
           registered_at = EXCLUDED.registered_at, responses = EXCLUDED.responses`,
        [
          u.id, u.status ?? '', u.checkingStatus ?? '', u.eventId, u.userId, String(u.email).trim(),
          u.teamId ?? '', u.teamInviteCode ?? '', u.paymentStatus ?? '', u.paymentDetails?.amount ?? null,
          ts(u.paidAt), ts(u.registeredAt), JSON.stringify(u.responses ?? []),
        ]
      );
    }

    await client.query('COMMIT');
    console.log(`Imported ${teams.length} team registrations and ${users.length} user registrations.`);

    // Sanity report: users that will not be able to log in
    const orphans = await client.query(
      `SELECT ur.email, ur.team_id FROM portal_user_registrations ur
       LEFT JOIN portal_team_registrations tr ON tr.id = ur.team_id
       WHERE ur.team_id = '' OR tr.id IS NULL OR NOT (ur.user_id = ANY(tr.member_ids))`
    );
    if (orphans.rows.length) {
      console.warn(`${orphans.rows.length} registrations have no team, an unknown team, or are not in memberIds:`);
      orphans.rows.slice(0, 20).forEach((r) => console.warn(`  ${r.email} (team: ${r.team_id || 'none'})`));
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Import failed:', err.message);
  process.exit(1);
});
