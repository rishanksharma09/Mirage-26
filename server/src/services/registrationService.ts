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
 * Removes a team's registration and removes the team from the game and leaderboard.
 */
export async function removeRegisteredTeam(teamId: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Fetch team info before deleting so we can also clean up the game team
    const regRes = await client.query(
      `SELECT id, team_name, invite_code FROM portal_team_registrations WHERE id = $1`,
      [teamId]
    );
    const reg = regRes.rows[0];

    await client.query(`DELETE FROM portal_user_registrations WHERE team_id = $1`, [teamId]);
    const res = await client.query(`DELETE FROM portal_team_registrations WHERE id = $1`, [teamId]);

    // Also delete from game teams table (cascading all collections, clues, adjustments, checkins)
    if (reg) {
      await client.query(
        `DELETE FROM teams WHERE id = $1 OR LOWER(name) = LOWER($2) OR UPPER(code) = UPPER($3)`,
        [teamId, reg.team_name, reg.invite_code]
      );
    } else {
      await client.query(`DELETE FROM teams WHERE id = $1`, [teamId]);
    }

    await client.query('COMMIT');
    return (res.rowCount ?? 0) > 0 || !!reg;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// ── CSV / Spreadsheet Import ──────────────────────────────────────────

export interface CsvImportDetail {
  teamName: string;
  action: 'created' | 'updated' | 'unchanged';
  addedMembers: string[];
  totalMembers: number;
}

export interface CsvImportResult {
  teamsCreated: number;
  teamsUpdated: number;
  membersAdded: number;
  teamsUnchanged: number;
  details: CsvImportDetail[];
  errors: string[];
}

export function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  // Detect delimiter from header line: tabs vs commas vs semicolons
  const firstLine = lines[0];
  let delimiter = ',';
  if (firstLine.includes('\t')) delimiter = '\t';
  else if (!firstLine.includes(',') && firstLine.includes(';')) delimiter = ';';

  return lines.map((line) => {
    const row: string[] = [];
    let inQuotes = false;
    let current = '';
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        row.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    row.push(current.trim());
    return row;
  });
}

/**
 * Imports or updates team registrations from raw CSV/TSV text.
 * - Creates teams not yet in DB.
 * - For teams already in DB, appends any new members from CSV without deleting existing ones.
 */
export async function importTeamsFromCsv(csvText: string): Promise<CsvImportResult> {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new RegistrationError(400, 'CSV is empty or missing data rows.');
  }

  const header = rows[0].map((h) => h.toLowerCase().trim());
  const teamCol = header.findIndex((h) => /^(team|team[_\s]?name)$/i.test(h));
  const emailCol = header.findIndex((h) => /^(email|email[_\s]?(id|address)?)$/i.test(h));
  const codeCol = header.findIndex((h) => /^(team[_\s]?invite[_\s]?code|invite[_\s]?code|team[_\s]?code|code)$/i.test(h));
  const nameCol = header.findIndex((h) => /^(name|participant|participant[_\s]?name|student[_\s]?name)$/i.test(h));
  const phoneCol = header.findIndex((h) => /^(phone|mobile|phone[_\s]?number|contact)$/i.test(h));
  const collegeCol = header.findIndex((h) => /^(college|university|institute)$/i.test(h));

  if (teamCol === -1 || emailCol === -1) {
    throw new RegistrationError(400, "CSV header must contain 'Team' and 'Email' columns.");
  }

  interface CsvMember {
    name: string;
    email: string;
    phone: string;
    college: string;
  }
  interface CsvTeam {
    teamName: string;
    inviteCode: string;
    members: CsvMember[];
  }

  const teamsMap = new Map<string, CsvTeam>();
  const errors: string[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rawTeam = row[teamCol]?.trim();
    const rawEmail = row[emailCol]?.trim().toLowerCase();
    if (!rawTeam || !rawEmail) continue;

    if (!EMAIL_RE.test(rawEmail)) {
      errors.push(`Row ${i + 1}: "${rawEmail}" is not a valid email (Team: ${rawTeam}).`);
      continue;
    }

    const key = rawTeam.toLowerCase();
    let teamObj = teamsMap.get(key);
    if (!teamObj) {
      const rawCode = codeCol !== -1 ? (row[codeCol]?.trim() || '') : '';
      const cleanCode = /^[A-Z0-9_-]{2,32}$/i.test(rawCode) ? rawCode.toUpperCase() : defaultCode(rawTeam);
      teamObj = { teamName: rawTeam, inviteCode: cleanCode, members: [] };
      teamsMap.set(key, teamObj);
    }

    if (!teamObj.members.some((m) => m.email === rawEmail)) {
      teamObj.members.push({
        name: nameCol !== -1 ? (row[nameCol]?.trim() || '') : '',
        email: rawEmail,
        phone: phoneCol !== -1 ? (row[phoneCol]?.trim() || '') : '',
        college: collegeCol !== -1 ? (row[collegeCol]?.trim() || '') : '',
      });
    }
  }

  if (teamsMap.size === 0) {
    throw new RegistrationError(400, 'No valid team and email entries found in CSV.');
  }

  let teamsCreated = 0;
  let teamsUpdated = 0;
  let teamsUnchanged = 0;
  let membersAdded = 0;
  const details: CsvImportDetail[] = [];
  const event = eventId();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const parsed of teamsMap.values()) {
      const targetTeamId = teamIdForName(parsed.teamName);

      // Check if team exists by ID or by case-insensitive name
      const existing = await client.query(
        `SELECT id, team_name, invite_code, leader_user_id, member_ids
         FROM portal_team_registrations
         WHERE id = $1 OR LOWER(team_name) = LOWER($2)
         LIMIT 1
         FOR UPDATE`,
        [targetTeamId, parsed.teamName]
      );

      if (!existing.rows[0]) {
        // --- CASE A: Team does NOT exist -> CREATE IT ---
        let code = parsed.inviteCode;
        const codeClash = await client.query(
          `SELECT id FROM portal_team_registrations WHERE UPPER(invite_code) = $1 LIMIT 1`,
          [code]
        );
        if (codeClash.rows[0]) {
          code = `${code.slice(0, 8)}_${Math.floor(1000 + Math.random() * 9000)}`;
        }

        const validMembers: CsvMember[] = [];
        for (const m of parsed.members) {
          const clash = await client.query(
            `SELECT ur.email, COALESCE(tr.team_name, ur.team_id) AS team_name
             FROM portal_user_registrations ur
             LEFT JOIN portal_team_registrations tr ON tr.id = ur.team_id
             WHERE LOWER(ur.email) = $1
             LIMIT 1`,
            [m.email]
          );
          if (clash.rows[0]) {
            errors.push(`${m.email} is already registered in team "${clash.rows[0].team_name}". Skipped.`);
          } else {
            validMembers.push(m);
          }
        }

        if (validMembers.length === 0) {
          errors.push(`Team "${parsed.teamName}" skipped: all members already registered in other teams.`);
          continue;
        }

        const userIds = validMembers.map((m) => `seed_${m.email}`);
        const leaderUserId = userIds[0];

        await client.query(
          `INSERT INTO portal_team_registrations
             (id, status, team_name, event_id, leader_user_id, invite_code, member_ids, paid, created_at, updated_at)
           VALUES ($1, 'confirmed', $2, $3, $4, $5, $6, TRUE, NOW(), NOW())`,
          [targetTeamId, parsed.teamName, event, leaderUserId, code, userIds]
        );

        for (const m of validMembers) {
          const userId = `seed_${m.email}`;
          const responses = JSON.stringify([
            { question: 'Name', answer: m.name },
            { question: 'Phone', answer: m.phone },
            { question: 'College', answer: m.college },
          ]);
          await client.query(
            `INSERT INTO portal_user_registrations
               (id, status, event_id, user_id, email, team_id, team_invite_code, payment_status, responses, registered_at)
             VALUES ($1, 'confirmed', $2, $1, $3, $4, $5, 'paid', $6, NOW())
             ON CONFLICT (id) DO UPDATE SET
               status = 'confirmed', email = EXCLUDED.email, team_id = EXCLUDED.team_id,
               team_invite_code = EXCLUDED.team_invite_code, responses = EXCLUDED.responses`,
            [userId, event, m.email, targetTeamId, code, responses]
          );
        }

        teamsCreated++;
        membersAdded += validMembers.length;
        details.push({
          teamName: parsed.teamName,
          action: 'created',
          addedMembers: validMembers.map((m) => m.email),
          totalMembers: validMembers.length,
        });
      } else {
        // --- CASE B: Team ALREADY exists -> ADD NEW MEMBERS ONLY ---
        const teamRow = existing.rows[0];
        const actualTeamId = teamRow.id;
        const currentMemberIds: string[] = teamRow.member_ids || [];

        const existingUsers = await client.query(
          `SELECT LOWER(email) AS email FROM portal_user_registrations WHERE team_id = $1`,
          [actualTeamId]
        );
        const existingEmails = new Set<string>(existingUsers.rows.map((r: any) => r.email));

        const newMembers: CsvMember[] = [];
        for (const m of parsed.members) {
          if (existingEmails.has(m.email)) continue; // already in team

          const clash = await client.query(
            `SELECT ur.email, COALESCE(tr.team_name, ur.team_id) AS team_name
             FROM portal_user_registrations ur
             LEFT JOIN portal_team_registrations tr ON tr.id = ur.team_id
             WHERE LOWER(ur.email) = $1 AND ur.team_id <> $2
             LIMIT 1`,
            [m.email, actualTeamId]
          );
          if (clash.rows[0]) {
            errors.push(`${m.email} is already in another team "${clash.rows[0].team_name}". Not added to "${teamRow.team_name}".`);
          } else {
            newMembers.push(m);
          }
        }

        if (newMembers.length > 0) {
          const newUserIds = newMembers.map((m) => `seed_${m.email}`);
          const combinedMemberIds = Array.from(new Set([...currentMemberIds, ...newUserIds]));

          await client.query(
            `UPDATE portal_team_registrations
             SET member_ids = $1, updated_at = NOW()
             WHERE id = $2`,
            [combinedMemberIds, actualTeamId]
          );

          for (const m of newMembers) {
            const userId = `seed_${m.email}`;
            const responses = JSON.stringify([
              { question: 'Name', answer: m.name },
              { question: 'Phone', answer: m.phone },
              { question: 'College', answer: m.college },
            ]);
            await client.query(
              `INSERT INTO portal_user_registrations
                 (id, status, event_id, user_id, email, team_id, team_invite_code, payment_status, responses, registered_at)
               VALUES ($1, 'confirmed', $2, $1, $3, $4, $5, 'paid', $6, NOW())
               ON CONFLICT (id) DO UPDATE SET
                 status = 'confirmed', email = EXCLUDED.email, team_id = EXCLUDED.team_id,
                 team_invite_code = EXCLUDED.team_invite_code, responses = EXCLUDED.responses`,
              [userId, event, m.email, actualTeamId, teamRow.invite_code, responses]
            );
          }

          teamsUpdated++;
          membersAdded += newMembers.length;
          details.push({
            teamName: teamRow.team_name,
            action: 'updated',
            addedMembers: newMembers.map((m) => m.email),
            totalMembers: combinedMemberIds.length,
          });
        } else {
          teamsUnchanged++;
          details.push({
            teamName: teamRow.team_name,
            action: 'unchanged',
            addedMembers: [],
            totalMembers: currentMemberIds.length,
          });
        }
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return {
    teamsCreated,
    teamsUpdated,
    teamsUnchanged,
    membersAdded,
    details,
    errors,
  };
}
