import { pool, query } from '../db/postgres.js';

/**
 * Teams allowed to play, managed from the admin panel.
 *
 * Writes the same portal tables the registration-portal import and `npm run seed:teams` use
 * (portal_team_registrations + portal_user_registrations), so a player signs in with Google
 * using one of these emails and the game team is created on their first login.
 */

export interface RegisteredTeam {
  teamId: string;
  name: string;
  code: string;
  members: { email: string; isLeader: boolean }[];
  /** True once someone has logged in: the game team exists with score and progress. */
  inGame: boolean;
  score: number | null;
}

export interface SaveTeamInput {
  /** Existing team to edit; omit to create a new one. */
  teamId?: string;
  name: string;
  code?: string;
  /** First email is the team leader. */
  emails: string[];
}

export class RegistrationError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_MEMBERS = 20;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);

/** Same rules as the seed script so both produce the same ids and codes. */
export const teamIdForName = (name: string) => `team_${slug(name)}`;
const defaultCode = (name: string) => slug(name).replace(/_/g, '').slice(0, 10).toUpperCase();

const eventId = () => process.env.MIRAGE_EVENT_ID || 'mirage';
/** Login only filters by event when MIRAGE_EVENT_ID is set; conflict checks follow the same rule. */
const eventFilter = () => process.env.MIRAGE_EVENT_ID || null;

export async function listRegisteredTeams(): Promise<RegisteredTeam[]> {
  const res = await query(
    `SELECT tr.id, tr.team_name, tr.invite_code, tr.leader_user_id,
            g.id AS game_id, g.score,
            COALESCE(
              json_agg(json_build_object('email', ur.email, 'userId', ur.user_id) ORDER BY ur.email)
                FILTER (WHERE ur.id IS NOT NULL),
              '[]'
            ) AS members
     FROM portal_team_registrations tr
     LEFT JOIN portal_user_registrations ur ON ur.team_id = tr.id
     LEFT JOIN teams g ON g.id = tr.id
     WHERE ($1::text IS NULL OR tr.event_id = $1)
     GROUP BY tr.id, g.id
     ORDER BY LOWER(tr.team_name)`,
    [eventFilter()]
  );
  return res.rows.map((r: any) => {
    const members = (r.members as { email: string; userId: string }[])
      .map((m) => ({ email: m.email, isLeader: m.userId === r.leader_user_id }))
      .sort((a, b) => Number(b.isLeader) - Number(a.isLeader));
    return {
      teamId: r.id,
      name: r.team_name,
      code: r.invite_code,
      members,
      inGame: !!r.game_id,
      score: r.game_id ? Number(r.score) : null,
    };
  });
}

function clean(input: SaveTeamInput): { name: string; code: string; emails: string[] } {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new RegistrationError(400, 'Team name is required.');
  if (name.length > 128) throw new RegistrationError(400, 'Team name is too long (max 128 characters).');
  if (!slug(name)) throw new RegistrationError(400, 'Team name needs at least one letter or number.');

  const rawCode = typeof input.code === 'string' ? input.code.trim() : '';
  const code = (rawCode || defaultCode(name)).toUpperCase();
  if (!/^[A-Z0-9_-]{2,32}$/.test(code)) {
    throw new RegistrationError(400, 'Team code must be 2–32 letters, numbers, - or _.');
  }

  if (!Array.isArray(input.emails)) throw new RegistrationError(400, 'Add at least one member email.');
  const emails: string[] = [];
  for (const e of input.emails) {
    const email = String(e).trim().toLowerCase();
    if (!email) continue;
    if (!EMAIL_RE.test(email)) throw new RegistrationError(400, `"${e}" is not a valid email.`);
    if (emails.includes(email)) throw new RegistrationError(400, `${email} is listed twice.`);
    emails.push(email);
  }
  if (emails.length === 0) throw new RegistrationError(400, 'Add at least one member email.');
  if (emails.length > MAX_MEMBERS) throw new RegistrationError(400, `A team can have at most ${MAX_MEMBERS} members.`);
  return { name, code, emails };
}

/** Creates a team, or replaces an existing team's name, code and member list. */
export async function saveRegisteredTeam(input: SaveTeamInput): Promise<RegisteredTeam> {
  const { name, code, emails } = clean(input);
  const editing = typeof input.teamId === 'string' && input.teamId.length > 0;
  const teamId = editing ? input.teamId! : teamIdForName(name);
  const event = eventId();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query(`SELECT id FROM portal_team_registrations WHERE id = $1 FOR UPDATE`, [teamId]);
    if (editing && !existing.rows[0]) throw new RegistrationError(404, 'That team no longer exists. Refresh the list.');
    if (!editing && existing.rows[0]) {
      throw new RegistrationError(409, `A team named "${name}" already exists. Edit it instead.`);
    }

    const sameName = await client.query(
      `SELECT id FROM portal_team_registrations WHERE LOWER(team_name) = LOWER($1) AND id <> $2 LIMIT 1`,
      [name, teamId]
    );
    if (sameName.rows[0]) throw new RegistrationError(409, `Another team is already called "${name}".`);

    const sameCode = await client.query(
      `SELECT team_name FROM portal_team_registrations WHERE UPPER(invite_code) = $1 AND id <> $2 LIMIT 1`,
      [code, teamId]
    );
    if (sameCode.rows[0]) throw new RegistrationError(409, `Code ${code} is already used by ${sameCode.rows[0].team_name}.`);

    // An email can only belong to one team, or login can't tell which team the player is on.
    const taken = await client.query(
      `SELECT ur.email, COALESCE(tr.team_name, ur.team_id) AS team_name
       FROM portal_user_registrations ur
       LEFT JOIN portal_team_registrations tr ON tr.id = ur.team_id
       WHERE LOWER(ur.email) = ANY($1::text[]) AND ur.team_id <> $2
         AND ($3::text IS NULL OR ur.event_id = $3)
       LIMIT 1`,
      [emails, teamId, eventFilter()]
    );
    if (taken.rows[0]) {
      throw new RegistrationError(
        409,
        `${taken.rows[0].email} is already in team ${taken.rows[0].team_name}. Remove it there first.`
      );
    }

    const userIds = emails.map((e) => `seed_${e}`);
    await client.query(
      `INSERT INTO portal_team_registrations
         (id, status, team_name, event_id, leader_user_id, invite_code, member_ids, paid, created_at, updated_at)
       VALUES ($1, 'confirmed', $2, $3, $4, $5, $6, TRUE, NOW(), NOW())
       ON CONFLICT (id) DO UPDATE SET
         team_name = EXCLUDED.team_name, leader_user_id = EXCLUDED.leader_user_id,
         invite_code = EXCLUDED.invite_code, member_ids = EXCLUDED.member_ids, updated_at = NOW()`,
      [teamId, name, event, userIds[0], code, userIds]
    );

    // Members dropped from the list (including rows from a portal import) can no longer sign in.
    await client.query(`DELETE FROM portal_user_registrations WHERE team_id = $1 AND id <> ALL($2::text[])`, [
      teamId,
      userIds,
    ]);
    for (let i = 0; i < emails.length; i++) {
      await client.query(
        `INSERT INTO portal_user_registrations
           (id, status, event_id, user_id, email, team_id, team_invite_code, payment_status, registered_at)
         VALUES ($1, 'confirmed', $2, $1, $3, $4, $5, 'paid', NOW())
         ON CONFLICT (id) DO UPDATE SET
           status = 'confirmed', email = EXCLUDED.email,
           team_id = EXCLUDED.team_id, team_invite_code = EXCLUDED.team_invite_code`,
        [userIds[i], event, emails[i], teamId, code]
      );
    }

    // Keep the leaderboard name in step if the team has already played.
    await client.query(`UPDATE teams SET name = $2 WHERE id = $1`, [teamId, name]);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const saved = (await listRegisteredTeams()).find((t) => t.teamId === teamId);
  if (!saved) throw new RegistrationError(500, 'Team saved but could not be read back.');
  return saved;
}

/**
 * Removes a team's registration so its members can no longer sign in. Game progress
 * (score, objects) of a team that has already played is kept on the leaderboard.
 */
export async function removeRegisteredTeam(teamId: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM portal_user_registrations WHERE team_id = $1`, [teamId]);
    const res = await client.query(`DELETE FROM portal_team_registrations WHERE id = $1`, [teamId]);
    await client.query('COMMIT');
    return (res.rowCount ?? 0) > 0;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
