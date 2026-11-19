/**
 * MIRAGE: THE HEIST - Game Balance, Timeline & Config Constants
 */

export const GAME_CONSTANTS = {
  // Game Duration (150 minutes / 2.5 hours)
  TOTAL_DURATION_MINUTES: 150,
  FINAL_WARNING_MINUTES: 145,

  // GPS & Geofencing
  GEOFENCE: {
    MAX_ALLOWABLE_ACCURACY_METERS: 35, // collections with a worse GPS fix are rejected
  },

  // Power-up schedule
  POWER_UPS: {
    CYCLE_INTERVAL_MINUTES: 30, // Trigger at 30, 60, 90, 120 mins
    DURATION_MINUTES: 10,       // Active for 10 mins
    DOUBLE_LOOT_MULTIPLIER: 2,
    AVAILABLE_TYPES: [
      'DOUBLE_LOOT',
      'EXTRA_HINT',
      'RARE_RADAR',
      'LOCATION_REVEAL',
      'SHIELD',
    ] as const,
  },

  // Surprise Security Scan event
  SECURITY_SCAN: {
    TRIGGER_MIN_MINUTES: 45,
    TRIGGER_MAX_MINUTES: 50,
    WINDOW_MINUTES: 7,
    PENALTY_POINTS: 100,
    /** Crew members who must each be scanned to clear the team (fewer if the team is smaller). */
    REQUIRED_MEMBERS: 2,
    LOCATION_CODE: 'COS',
  },

  // Live updates & load protection
  LIVE: {
    LEADERBOARD_TOP_N: 20,             // rows broadcast to everyone
    LEADERBOARD_INTERVAL_MS: 5000,     // max one leaderboard broadcast per interval
    NEARBY_MIN_INTERVAL_MS: 2000,      // server ignores nearby checks faster than this per connection
    NEARBY_MOVE_METERS: 10,            // client re-checks after moving this far...
    NEARBY_MAX_AGE_MS: 15000,          // ...or after this long
    WRONG_ANSWERS_PER_WINDOW: 5,       // per team, per object
    WRONG_ANSWER_WINDOW_SECONDS: 60,
  },

  // Clue chain
  CLUES: {
    MAX_ACTIVE: 3, // A bonus find past this limit awards points but no new clue
  },
} as const;

