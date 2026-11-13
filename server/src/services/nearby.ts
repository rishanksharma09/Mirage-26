import type { HeistTarget, NearbyResult } from '@mirage/shared';
import { targetService } from './targetService.js';
import { getCollected } from './collectedCache.js';
import { toPublicTarget } from './teamService.js';
import { calculateDistanceMeters } from '../utils/geo.js';

/**
 * Closest object the team has NOT collected whose geofence contains the player,
 * clued or not. One Redis read + distance math over the objects; no Postgres.
 */
export async function findNearby(teamId: string, latitude: number, longitude: number): Promise<NearbyResult> {
  const collected = await getCollected(teamId);

  let nearest: { target: HeistTarget; distance: number } | null = null;
  for (const target of targetService.getAllTargets()) {
    if (collected.has(target.id)) continue;
    const distance = calculateDistanceMeters(latitude, longitude, target.latitude, target.longitude);
    if (distance <= target.radiusMeters && (!nearest || distance < nearest.distance)) {
      nearest = { target, distance };
    }
  }

  return {
    target: nearest ? toPublicTarget(nearest.target) : null,
    distanceMeters: nearest ? Math.round(nearest.distance) : null,
  };
}
