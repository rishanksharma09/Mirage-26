import type { Team } from '@mirage/shared';
import { GAME_CONSTANTS } from '@mirage/shared';

/** How far the team is with the running security scan. */
export function getScanProgress(team: Team | null | undefined, playerEmail: string | null | undefined) {
  const checkins = team?.securityScanCheckins ?? [];
  const required = team?.securityScanRequired ?? GAME_CONSTANTS.SECURITY_SCAN.REQUIRED_MEMBERS;
  return {
    scanned: Math.min(checkins.length, required),
    required,
    /** This phone's player has already been scanned. */
    meScanned: !!playerEmail && checkins.includes(playerEmail.toLowerCase()),
    cleared: !!team?.securityScanCleared,
    checkins,
  };
}

/** "CREW SCANNED 1/2" with one pip per required member. `tone` matches the card it sits on. */
export function ScanProgress({
  scanned,
  required,
  meScanned,
  tone = 'alarm',
}: {
  scanned: number;
  required: number;
  meScanned: boolean;
  tone?: 'alarm' | 'paper';
}) {
  const filled = tone === 'alarm' ? 'bg-[#FFF6EC]' : 'bg-[#2F7A45]';
  const empty = tone === 'alarm' ? 'border border-[#FFF6EC]/70' : 'border border-ink-muted';
  const left = required - scanned;
  return (
    <div className={`flex items-center justify-between gap-3 text-[11px] px-2.5 py-2 ${tone === 'alarm' ? 'bg-black/25' : 'bg-paper-dim'}`}>
      <div className="flex items-center gap-2">
        <div className="flex gap-1" aria-hidden="true">
          {Array.from({ length: required }, (_, i) => (
            <span key={i} className={`w-3 h-3 ${i < scanned ? filled : empty}`} />
          ))}
        </div>
        <span>
          <strong className="font-bold tracking-[0.1em]">
            CREW SCANNED {scanned}/{required}
          </strong>
        </span>
      </div>
      <span className="text-right opacity-90">
        {left <= 0 ? 'Done' : meScanned ? `You're scanned · ${left} more` : `${left} more needed`}
      </span>
    </div>
  );
}
