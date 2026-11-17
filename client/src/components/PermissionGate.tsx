import { useEffect, useState } from 'react';
import { MapPin, Camera, RotateCcw } from 'lucide-react';
import { useGame } from '../context/GameContext';

/**
 * Full-screen notice when location or camera access is blocked. The game needs both:
 * location to find nearby objects, the camera to reveal them.
 *
 * Location: detected from the GPS watch (permission denied error).
 * Camera: detected up front where the browser supports the Permissions API (Chrome/Android);
 * elsewhere it is caught when the camera is opened (see ARDiscovery).
 */
export function PermissionGate() {
  const { geo } = useGame();
  const cameraDenied = useCameraDenied();

  const locationDenied = geo.permissionDenied;
  if (!locationDenied && !cameraDenied) return null;

  const blocked = [locationDenied && 'location', cameraDenied && 'camera'].filter(Boolean).join(' and ');

  return (
    <div className="fixed inset-0 z-[60] bg-mirage-bg flex flex-col items-center justify-center px-4 py-8 overflow-y-auto">
      <div className="w-full max-w-sm bg-alarm text-[#FFF6EC]">
        <div className="hazard h-2" aria-hidden="true" />
        <div className="p-5 space-y-4" role="alert">
          <div className="text-[10px] font-bold tracking-[0.3em]">ACCESS REQUIRED</div>
          <h1 className="font-display text-[34px] leading-none uppercase">Grant access to play</h1>
          <p className="font-type text-[15px] leading-snug">
            Please grant the location and camera access to play the game. Your {blocked} access is currently blocked.
          </p>

          <ul className="space-y-2">
            <li className={`flex items-center gap-2.5 px-3 py-2.5 ${locationDenied ? 'bg-black/30' : 'bg-black/10 opacity-70'}`}>
              <MapPin className="w-4 h-4 shrink-0" />
              <span className="text-[12px] font-bold flex-1">LOCATION</span>
              <span className="text-[10px] font-bold tracking-[0.15em]">{locationDenied ? 'BLOCKED' : 'OK'}</span>
            </li>
            <li className={`flex items-center gap-2.5 px-3 py-2.5 ${cameraDenied ? 'bg-black/30' : 'bg-black/10 opacity-70'}`}>
              <Camera className="w-4 h-4 shrink-0" />
              <span className="text-[12px] font-bold flex-1">CAMERA</span>
              <span className="text-[10px] font-bold tracking-[0.15em]">{cameraDenied ? 'BLOCKED' : 'OK'}</span>
            </li>
          </ul>

          <PermissionHowTo />

          <button onClick={() => window.location.reload()} className="btn btn-ink w-full">
            <RotateCcw className="w-4 h-4" />
            I've allowed it, try again
          </button>
        </div>
      </div>
    </div>
  );
}

/** Short per-phone steps for unblocking a site's location / camera access. */
export function PermissionHowTo({ tone = 'alarm' }: { tone?: 'alarm' | 'paper' }) {
  const box = tone === 'alarm' ? 'bg-black/25' : 'bg-paper-dim text-ink';
  return (
    <div className={`${box} p-3 space-y-1.5 text-[11px] leading-snug`}>
      <div className="font-bold tracking-[0.15em]">HOW TO ALLOW</div>
      <div>
        <strong>Android (Chrome):</strong> tap the icon left of the address bar → Permissions → allow Location and Camera.
      </div>
      <div>
        <strong>iPhone (Safari):</strong> tap "aA" in the address bar → Website Settings → set Location and Camera to Allow. Also
        check Settings → Privacy → Location Services is on for Safari.
      </div>
    </div>
  );
}

/** True when the browser reports camera access as blocked (only where the Permissions API supports "camera"). */
function useCameraDenied() {
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    let status: PermissionStatus | null = null;
    const update = () => setDenied(status?.state === 'denied');
    navigator.permissions
      ?.query({ name: 'camera' as PermissionName })
      .then((s) => {
        status = s;
        update();
        s.addEventListener('change', update);
      })
      .catch(() => {}); // Safari / Firefox: not supported, checked when the camera opens instead
    return () => status?.removeEventListener('change', update);
  }, []);
  return denied;
}
