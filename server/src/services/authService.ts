import 'dotenv/config';
import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import { query } from '../db/postgres.js';

/**
 * Login via Google:
 *   Google ID token -> verified email -> portal_user_registrations -> team
 *
 * Config (server/.env):
 *   GOOGLE_CLIENT_ID          required; OAuth client the ID token must be issued for
 *   JWT_SECRET                required in production; signs game session tokens
 *   MIRAGE_EVENT_ID           optional; only accept registrations for this portal event
 *   ALLOWED_USER_STATUSES     optional, comma-separated; accepted UserRegistration.status values
 *   ALLOWED_TEAM_STATUSES     optional, comma-separated; accepted TeamRegistration.status values
 * Unset optional filters mean "accept anything".
 */

const SESSION_TTL = '12h';

const listEnv = (name: string): string[] =>
  (process.env[name] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production.');
  }
  jwtSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[Auth] JWT_SECRET not set: using a random secret (sessions reset on restart).');
}

const googleClient = new OAuth2Client();

export interface GoogleIdentity {
  email: string;
  name: string;
  picture?: string;
}

export interface SessionClaims {
  teamId: string;
  userId: string;
  email: string;
  name: string;
}

export interface PortalTeam {
  teamId: string;
  teamName: string;
  inviteCode: string;
  userId: string;
}

export class AuthError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** PIN login and test tools for local development (never in production). */
export function devToolsEnabled(): boolean {
  return process.env.ALLOW_DEV_LOGIN === 'true' && process.env.NODE_ENV !== 'production';
}

export function getGoogleClientId(): string | null {
  return process.env.GOOGLE_CLIENT_ID || null;
}

/** Verifies a Google ID token (signature, audience, expiry) and returns the verified email. */
export async function verifyGoogleCredential(credential: string): Promise<GoogleIdentity> {
  const audience = getGoogleClientId();
  if (!audience) throw new AuthError(500, 'Google sign-in is not configured on the server.');

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience });
    payload = ticket.getPayload();
  } catch {
    throw new AuthError(401, 'Google sign-in could not be verified. Please try again.');
  }

  if (!payload?.email || !payload.email_verified) {
    throw new AuthError(401, 'Your Google account email is not verified.');
  }
  return { email: payload.email.toLowerCase(), name: payload.name || payload.email, picture: payload.picture };
}

/**
 * Finds the team an email is registered with in the imported portal data.
 * Throws AuthError with a player-facing reason when they can't play.
 */
export async function findPortalTeamByEmail(email: string): Promise<PortalTeam> {
  const eventId = process.env.MIRAGE_EVENT_ID || null;
  const userStatuses = listEnv('ALLOWED_USER_STATUSES');
  const teamStatuses = listEnv('ALLOWED_TEAM_STATUSES');

  let rows: any[];
  try {
    const res = await query(
      `SELECT ur.user_id, ur.status AS user_status, ur.team_id, ur.event_id,
              tr.id AS found_team_id, tr.team_name, tr.invite_code, tr.status AS team_status,
              tr.member_ids
       FROM portal_user_registrations ur
       LEFT JOIN portal_team_registrations tr ON tr.id = ur.team_id
       WHERE LOWER(ur.email) = $1
         AND ($2::text IS NULL OR ur.event_id = $2)
       ORDER BY ur.registered_at DESC NULLS LAST`,
      [email.toLowerCase(), eventId]
    );
    rows = res.rows;
  } catch (err) {
    console.error('[Auth] Registration lookup failed:', (err as Error).message);
    throw new AuthError(503, 'Registration database is unavailable. Please try again shortly.');
  }

  if (rows.length === 0) {
    throw new AuthError(
      403,
      'Login will open on game day. Make sure to register yourself.'
    );
  }

  const teamIds = new Set(rows.map((r) => r.team_id).filter(Boolean));
  if (teamIds.size > 1) {
    // Usually means the email is registered for several portal events; MIRAGE_EVENT_ID disambiguates.
    console.error(`[Auth] ${email} maps to multiple teams: ${[...teamIds].join(', ')}. Set MIRAGE_EVENT_ID.`);
    throw new AuthError(409, 'Your email is linked to more than one team. Please contact the organisers.');
  }

  const row = rows.find((r) => r.team_id) ?? rows[0];

  if (userStatuses.length > 0 && !userStatuses.includes(row.user_status)) {
    throw new AuthError(403, `Your registration is not confirmed (status: ${row.user_status || 'unknown'}).`);
  }
  if (!row.team_id) {
    throw new AuthError(403, 'You are registered but not part of a team yet. Join a team on the registration portal.');
  }
  if (!row.found_team_id) {
    throw new AuthError(403, 'Your team could not be found. Please contact the organisers.');
  }
  if (teamStatuses.length > 0 && !teamStatuses.includes(row.team_status)) {
    throw new AuthError(403, `Your team is not confirmed (status: ${row.team_status || 'unknown'}).`);
  }
  if (!(row.member_ids as string[]).includes(row.user_id)) {
    throw new AuthError(403, 'You are not listed as a member of your team. Please contact the organisers.');
  }

  return { teamId: row.team_id, teamName: row.team_name, inviteCode: row.invite_code, userId: row.user_id };
}

export function signSession(claims: SessionClaims): string {
  return jwt.sign(claims, jwtSecret!, { expiresIn: SESSION_TTL });
}

export function verifySession(token: string): SessionClaims | null {
  try {
    const decoded = jwt.verify(token, jwtSecret!) as jwt.JwtPayload & SessionClaims;
    if (!decoded.teamId) return null;
    return { teamId: decoded.teamId, userId: decoded.userId, email: decoded.email, name: decoded.name };
  } catch {
    return null;
  }
}
