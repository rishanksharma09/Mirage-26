/**
 * Seeds allowed emails (grouped into teams) without the registration portal export.
 *
 * Usage (from server/):
 *   npm run seed:teams -- <teams.json>
 *   cat teams.json | npm run seed:teams -- -        (read from stdin, handy with Docker)
 *
 * teams.json:
 *   [
 *     { "name": "Test Squad 1", "code": "TSQUAD1", "emails": ["a@gmail.com", "b@gmail.com"] },
 *     { "name": "Night Owls",   "code": "OWLS42",  "emails": ["c@gmail.com"] }
 *   ]
 *
 * - "code" is optional (generated from the name). The first email is the team leader.
 * - Safe to re-run: teams and emails are upserted. Moving an email to another team in the
 *   file moves it in the database too. Nothing else (scores, collections) is touched.
 * - Players then sign in with Google using one of these emails; the game team is created
 *   automatically on first login.
 */
import 'dotenv/config';
import fs from 'node:fs';
import { pool, initPostgres } from '../db/postgres.js';

interface SeedTeam {
  name: string;
  code?: string;
  emails: string[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);

function readInput(arg: string): SeedTeam[] {
  const raw = arg === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(arg, 'utf8');
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('The file must contain a JSON array of teams.');
  return data;
}

function validate(teams: SeedTeam[]): void {
  const seenEmails = new Map<string, string>();
  const seenCodes = new Set<string>();
  const seenIds = new Set<string>();
  teams.forEach((t, i) => {
    const where = `team #${i + 1}${t?.name ? ` (${t.name})` : ''}`;
    if (!t || typeof t.name !== 'string' || !t.name.trim()) throw new Error(`${where}: "name" is required.`);
    if (!Array.isArray(t.emails) || t.emails.length === 0) throw new Error(`${where}: "emails" must be a non-empty list.`);
    const id = `team_${slug(t.name)}`;
    if (seenIds.has(id)) throw new Error(`${where}: another team has the same name.`);
    seenIds.add(id);
    const code = (t.code || slug(t.name).replace(/_/g, '').slice(0, 10)).toUpperCase();
    if (seenCodes.has(code)) throw new Error(`${where}: code ${code} is used twice.`);
    seenCodes.add(code);
    for (const e of t.emails) {
      const email = String(e).trim().toLowerCase();
      if (!EMAIL_RE.test(email)) throw new Error(`${where}: "${e}" is not a valid email.`);
      if (seenEmails.has(email)) throw new Error(`${email} is listed in both ${seenEmails.get(email)} and ${t.name}.`);
      seenEmails.set(email, t.name);
    }
  });
}

async function main(): Promise<void> {
  const arg = process.argv[2];
  if (!arg) {
    console.error('Usage: npm run seed:teams -- <teams.json>   (or "-" to read stdin)');
    process.exit(1);
  }
  const teams = readInput(arg);
  validate(teams);

  await initPostgres(); // creates the tables on a fresh database
  const eventId = process.env.MIRAGE_EVENT_ID || 'mirage';
  const client = await pool.connect();
  let emailCount = 0;
  try {
    await client.query('BEGIN');
    for (const t of teams) {
      const teamId = `team_${slug(t.name)}`;
      const code = (t.code || slug(t.name).replace(/_/g, '').slice(0, 10)).toUpperCase();
      const emails = t.emails.map((e) => String(e).trim().toLowerCase());
      const userIds = emails.map((e) => `seed_${e}`);

      await client.query(
        `INSERT INTO portal_team_registrations
           (id, status, team_name, event_id, leader_user_id, invite_code, member_ids, paid, created_at, updated_at)
         VALUES ($1, 'confirmed', $2, $3, $4, $5, $6, TRUE, NOW(), NOW())
         ON CONFLICT (id) DO UPDATE SET
           team_name = EXCLUDED.team_name, event_id = EXCLUDED.event_id,
           leader_user_id = EXCLUDED.leader_user_id, invite_code = EXCLUDED.invite_code,
           member_ids = EXCLUDED.member_ids, updated_at = NOW()`,
        [teamId, t.name.trim(), eventId, userIds[0], code, userIds]
      );

      for (let i = 0; i < emails.length; i++) {
        await client.query(
          `INSERT INTO portal_user_registrations
             (id, status, event_id, user_id, email, team_id, team_invite_code, payment_status, registered_at)
           VALUES ($1, 'confirmed', $2, $1, $3, $4, $5, 'paid', NOW())
           ON CONFLICT (id) DO UPDATE SET
             event_id = EXCLUDED.event_id, email = EXCLUDED.email,
             team_id = EXCLUDED.team_id, team_invite_code = EXCLUDED.team_invite_code`,
          [userIds[i], eventId, emails[i], teamId, code]
        );
        emailCount++;
      }
      // An email moved here from another seeded team: drop it from that team's member list
      await client.query(
        `UPDATE portal_team_registrations
         SET member_ids = ARRAY(SELECT m FROM unnest(member_ids) m WHERE m <> ALL($2::text[]))
         WHERE id <> $1 AND member_ids && $2::text[]`,
        [teamId, userIds]
      );
      console.log(`  ${t.name.trim()}  [${code}]  ${emails.length} email(s)`);
    }
    await client.query('COMMIT');
    console.log(`Seeded ${teams.length} team(s), ${emailCount} email(s).`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err.message ?? err);
  process.exit(1);
});
