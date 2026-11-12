
-- Teams Table
CREATE TABLE IF NOT EXISTS teams (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  code VARCHAR(32) UNIQUE NOT NULL,
  score INT NOT NULL DEFAULT 0,
  hints_used INT NOT NULL DEFAULT 0,
  security_scan_cleared BOOLEAN NOT NULL DEFAULT FALSE,
  current_target_id VARCHAR(64),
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

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_teams_code ON teams(code);
CREATE INDEX IF NOT EXISTS idx_collections_team ON collections(team_id);
CREATE INDEX IF NOT EXISTS idx_transmissions_team ON oracle_transmissions(team_id);

