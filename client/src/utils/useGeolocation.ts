import { useState, useEffect } from 'react';

export interface GeoPosition {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  error: string | null;
  /** The player blocked location access for this site. */
  permissionDenied: boolean;
  timestamp: number | null;
}

export function useGeolocation(watch: boolean = true) {
  const [position, setPosition] = useState<GeoPosition>({
    latitude: null,
    longitude: null,
    accuracy: null,
    error: null,
    permissionDenied: false,
    timestamp: null,
  });
  // Bumped to restart watching (e.g. after the player allows location in settings)
  const [attempt, setAttempt] = useState(0);

  // If the browser can tell us, restart as soon as location is allowed again
  useEffect(() => {
    let status: PermissionStatus | null = null;
    const onChange = () => {
      if (status?.state === 'granted' || status?.state === 'prompt') setAttempt((a) => a + 1);
    };
    navigator.permissions
      ?.query({ name: 'geolocation' as PermissionName })
      .then((s) => {
        status = s;
        s.addEventListener('change', onChange);
      })
      .catch(() => {});
    return () => status?.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!navigator.geolocation) {
      setPosition((prev) => ({
        ...prev,
        error: 'Geolocation is not supported by this browser.',
      }));
      return;
    }

    const handleSuccess = (pos: GeolocationPosition) => {
      setPosition({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        error: null,
        permissionDenied: false,
        timestamp: pos.timestamp,
      });
    };

    const handleError = (err: GeolocationPositionError) => {
      setPosition((prev) => ({
        ...prev,
        error: err.message || 'Unable to retrieve location.',
        permissionDenied: err.code === err.PERMISSION_DENIED,
      }));
    };

    const options: PositionOptions = {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 10000,
    };

    if (watch) {
      const watchId = navigator.geolocation.watchPosition(handleSuccess, handleError, options);
      return () => navigator.geolocation.clearWatch(watchId);
    } else {
      navigator.geolocation.getCurrentPosition(handleSuccess, handleError, options);
    }
  }, [watch, attempt]);

  return position;
}

export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

