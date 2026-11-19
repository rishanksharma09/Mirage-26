
-- Teams Table
CREATE TABLE IF NOT EXISTS teams (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32) UNIQUE NOT NULL,
  score INT NOT NULL DEFAULT 0,
  -- When the team's current score was reached; used to break leaderboard ties.
  score_reached_at TIMESTAMP WITH TIME ZONE,
  security_scan_cleared BOOLEAN NOT NULL DEFAULT FALSE,
  last_active_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Target Collections Table (Audit log of all claimed 3D objects)
CREATE TABLE IF NOT EXISTS collections (
  id SERIAL PRIMARY KEY,
  team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  target_id VARCHAR(64) NOT NULL,
  points_awarded INT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  distance_meters INT,
  collected_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT unique_team_target UNIQUE(team_id, target_id)
);

-- Keep existing databases compatible with the score tie-breaker above.
ALTER TABLE teams ADD COLUMN IF NOT EXISTS score_reached_at TIMESTAMP WITH TIME ZONE;

-- Existing games have no score-history column. The latest collection is the
-- closest available representation of their last positive score update.
UPDATE teams t
SET score_reached_at = COALESCE(
  (SELECT MAX(c.collected_at) FROM collections c WHERE c.team_id = t.id),
  t.score_reached_at
)
WHERE t.score_reached_at IS NULL;

-- Team Clues (a team can hold up to 3 active clues; a clue becomes 'collected'
-- when its target object is collected, whether the team followed it or not)
CREATE TABLE IF NOT EXISTS team_clues (
  id SERIAL PRIMARY KEY,
  team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  target_id VARCHAR(64) NOT NULL,
  source_target_id VARCHAR(64),
  status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'collected')),
  issued_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  collected_at TIMESTAMP WITH TIME ZONE,
  CONSTRAINT unique_team_clue UNIQUE(team_id, target_id)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Imported from the registration portal (see src/scripts/importPortal.ts).
-- Mirrors the portal's TeamRegistration / UserRegistration schemas. Read-only
-- for the game: used to map a Google email to its team at login.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS portal_team_registrations (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT '',
  team_name TEXT NOT NULL,
  event_id TEXT NOT NULL,
  leader_user_id TEXT NOT NULL DEFAULT '',
  invite_code TEXT NOT NULL DEFAULT '',
  member_ids TEXT[] NOT NULL DEFAULT '{}',
  paid BOOLEAN NOT NULL DEFAULT FALSE,
  responses JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS portal_user_registrations (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT '',
  checking_status TEXT NOT NULL DEFAULT '',
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  team_id TEXT NOT NULL DEFAULT '',
  team_invite_code TEXT NOT NULL DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT '',
  payment_amount NUMERIC,
  paid_at TIMESTAMP WITH TIME ZONE,          -- NULL until payment goes through
  registered_at TIMESTAMP WITH TIME ZONE,
  responses JSONB NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_portal_user_reg_email ON portal_user_registrations (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_portal_user_reg_team ON portal_user_registrations (team_id);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_teams_code ON teams(code);
CREATE INDEX IF NOT EXISTS idx_collections_team ON collections(team_id);
CREATE INDEX IF NOT EXISTS idx_team_clues_team ON team_clues(team_id);

-- Admin score changes are kept separately from gameplay collections so every
-- manual correction has an audit trail.
CREATE TABLE IF NOT EXISTS score_adjustments (
  id SERIAL PRIMARY KEY,
  team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  delta INT NOT NULL,
  score_after INT NOT NULL,
  reason VARCHAR(500) NOT NULL,
  adjusted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_score_adjustments_team ON score_adjustments(team_id, adjusted_at DESC);

-- Game clock: a single row holding the official start/end of the game.
CREATE TABLE IF NOT EXISTS game_clock (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'running', 'ended')),
  started_at TIMESTAMP WITH TIME ZONE,
  ends_at TIMESTAMP WITH TIME ZONE,
  duration_minutes INT NOT NULL DEFAULT 150,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO game_clock (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Security scan check-ins for the running scan: which crew members have been scanned.
-- A team is cleared (teams.security_scan_cleared) once enough members have checked in.
-- Emptied whenever a new scan starts.
CREATE TABLE IF NOT EXISTS security_scan_checkins (
  team_id VARCHAR(64) NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  checked_in_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (team_id, email)
);
