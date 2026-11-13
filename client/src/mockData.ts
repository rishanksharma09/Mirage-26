import { SecurityScanEvent } from '@mirage/shared';

// Security scan demo state. Replaced by the server-driven scan when timed events are built.
export const MOCK_SECURITY_SCAN: SecurityScanEvent = {
  id: 'scan_cos_01',
  active: false,
  designatedLocationName: 'Center of Science (COS)',
  latitude: 30.3544,
  longitude: 76.3680,
  radiusMeters: 30,
  startedAt: Date.now(),
  deadline: Date.now() + 5 * 60 * 1000,
  reportingWindowMinutes: 5,
  penaltyPoints: 30,
  question: '',
  clearedTeamIds: [],
};
