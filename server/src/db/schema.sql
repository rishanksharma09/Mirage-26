
-- Teams Table
CREATE TABLE IF NOT EXISTS teams (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32) UNIQUE NOT NULL,
  score INT NOT NULL DEFAULT 0,
  hints_used INT NOT NULL DEFAULT 0,
  security_scan_cleared BOOLEAN NOT NULL DEFAULT FALSE,
  current_target_id VARCHAR(64), -- deprecated: superseded by team_clues
  last_known_lat DOUBLE PRECISION,
  last_known_lon DOUBLE PRECISION,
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

-- Security Scan Events
CREATE TABLE IF NOT EXISTS security_scans (
  id VARCHAR(64) PRIMARY KEY,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  location_name VARCHAR(128) NOT NULL,
  deadline TIMESTAMP WITH TIME ZONE NOT NULL,
  penalty_points INT NOT NULL DEFAULT 100,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ORACLE Story Transmissions & Broadcasts
CREATE TABLE IF NOT EXISTS oracle_transmissions (
  id VARCHAR(64) PRIMARY KEY,
  type VARCHAR(32) NOT NULL,
  title VARCHAR(256) NOT NULL,
  message TEXT NOT NULL,
  is_urgent BOOLEAN NOT NULL DEFAULT FALSE,
  team_id VARCHAR(64) REFERENCES teams(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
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
CREATE INDEX IF NOT EXISTS idx_transmissions_team ON oracle_transmissions(team_id);

