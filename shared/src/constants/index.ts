/**
 * MIRAGE: THE HEIST - Game Balance, Timeline & Config Constants
 */

export const GAME_CONSTANTS = {
  // Game Duration (150 minutes / 2.5 hours)
  TOTAL_DURATION_MINUTES: 150,
  FINAL_WARNING_MINUTES: 145,

  // Object scoring by rarity
  POINTS: {
    COMMON: 100,
    UNCOMMON_MIN: 150,
    UNCOMMON_MAX: 200,
    RARE_MIN: 300,
    RARE_MAX: 500,
  },

  // GPS & Geofencing
  GEOFENCE: {
    DEFAULT_RADIUS_METERS: 20,
    WARNING_DISTANCE_METERS: 50,
    MAX_ALLOWABLE_ACCURACY_METERS: 35,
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
    LOCATION_CODE: 'COS',
  },

  // Clue chain
  CLUES: {
    MAX_ACTIVE: 3, // A bonus find past this limit awards points but no new clue
  },

  // Campus footprint count target
  TARGET_TOTAL_LOCATIONS: 50,
  RARE_LOCATION_COUNT: 3,
} as const;

