import { ShieldCheck, EyeOff } from 'lucide-react';
import type { LeaderboardEntry } from '@mirage/shared';
import { useGame } from '../context/GameContext';
import { PageTransition } from '../components/ui/shared';

/** Mugshot silhouette for the wanted posters. */
function Mugshot({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#5E574A" strokeWidth="1.5">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
    </svg>
  );
}

function Poster({ entry, place, isMe }: { entry: LeaderboardEntry; place: 1 | 2 | 3; isMe: boolean }) {
  const first = place === 1;
  return (
    <div
      className={`paper relative p-2 flex flex-col items-center text-center gap-0.5 ${
        first ? 'border-[3px] border-loot' : place === 2 ? '-rotate-2' : 'rotate-2'
      } ${isMe ? 'outline outline-2 outline-offset-2 outline-alarm-bright' : ''}`}
    >
      <div className={`w-full bg-paper-dim flex items-center justify-center ${first ? 'h-24' : place === 2 ? 'h-[72px]' : 'h-16'}`}>
        <Mugshot size={first ? 52 : 38} />
      </div>
      <span className={`font-display leading-tight ${first ? 'text-[28px] text-loot-dark' : 'text-[22px]'}`}>#{place}</span>
      <span className="text-[10px] font-bold uppercase leading-tight break-words w-full">{entry.teamName}</span>
      <span className="font-type text-[13px]">{entry.score}</span>
      <span className="text-[9px] text-ink-muted">{entry.objectsCollectedCount} objects</span>
      {first && (
        <span className="stamp absolute top-9 -left-1 -right-1 text-center !px-1 text-alarm text-[13px] bg-paper/80 !border-2">
          PRIME SUSPECT
        </span>
      )}
      {isMe && <span className="absolute -top-2 -right-2 bg-alarm text-[#FFF6EC] text-[9px] font-bold px-1.5 py-0.5">YOU</span>}
    </div>
  );
}

export function LeaderboardPage() {
  const { leaderboard, team, totalTeams, leaderboardVisible } = useGame();

  if (!leaderboardVisible) {
    return (
      <PageTransition>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 text-center px-4">
          <EyeOff className="w-10 h-10 text-mirage-textMuted" />
          <div className="space-y-2">
            <h2 className="font-display text-[32px] leading-none uppercase text-mirage-accent">
              Leaderboard Hidden
            </h2>
            <p className="font-type text-[14px] text-mirage-textSecondary leading-relaxed max-w-xs">
              The organisers haven't revealed the leaderboard yet.
            </p>
          </div>
          <div className="paper p-5 space-y-2 text-center rotate-[0.5deg] max-w-sm">
            <span className="tape" aria-hidden="true" />
            <div className="label !tracking-[0.2em] font-bold text-ink-muted">BROADCAST ACTIVE</div>
            <div className="font-display text-2xl uppercase tracking-wider text-ink">
              Visit LT to see the leaderboard
            </div>
            <p className="font-type text-[13px] text-ink-muted leading-relaxed">
              Live standings and bounties are streaming on the main projector screen inside the Lecture Theatre (LT).
            </p>
          </div>
        </div>
      </PageTransition>
    );
  }

  const top3 = leaderboard.slice(0, 3);

  // Poster order: 2nd (left), 1st (centre, biggest), 3rd (right)
  const rank1 = top3[0];
  const rank2 = top3[1];
  const rank3 = top3[2];

  return (
    <PageTransition>
      <div className="space-y-5 pb-6">
        {/* Header */}
        <header className="text-center pt-2 pb-3 border-b border-dashed border-mirage-border">
          <h1 className="font-display text-[46px] leading-[1.05] tracking-[0.08em] text-mirage-accent">MOST WANTED</h1>
          {totalTeams > 0 && <div className="label">{totalTeams} CREWS AT LARGE</div>}
        </header>

        {/* 1. Top 3 posters */}
        {rank1 && (
          <div className="grid grid-cols-3 gap-2.5 items-end pt-2">
            <div>{rank2 && <Poster entry={rank2} place={2} isMe={team?.id === rank2.teamId} />}</div>
            <Poster entry={rank1} place={1} isMe={team?.id === rank1.teamId} />
            <div>{rank3 && <Poster entry={rank3} place={3} isMe={team?.id === rank3.teamId} />}</div>
          </div>
        )}

        {/* 2. Full list */}
        <section>
          <div className="flex items-center justify-between border-b border-mirage-border pb-2">
            <h2 className="label !text-mirage-text">ALL CREWS</h2>
            <span className="label">LOOT</span>
          </div>

          <ol>
            {leaderboard.map((entry) => {
              const isMe = team?.id === entry.teamId;

              return (
                <li
                  key={entry.teamId}
                  className={`flex items-center gap-3 px-2 py-2.5 ${
                    isMe ? 'bg-alarm text-[#FFF6EC]' : 'border-b border-mirage-surfaceAlt'
                  }`}
                >
                  <span
                    className={`font-display text-xl w-9 shrink-0 ${
                      isMe ? '' : entry.rank === 1 ? 'text-loot' : entry.rank <= 3 ? 'text-mirage-text' : 'text-mirage-textMuted'
                    }`}
                  >
                    {String(entry.rank).padStart(2, '0')}
                  </span>

                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-bold uppercase truncate">
                      {entry.teamName}
                      {isMe && ' · YOU'}
                    </div>
                    <div className={`text-[10px] flex items-center gap-2 mt-0.5 ${isMe ? 'text-[#FFF6EC]/85' : 'text-mirage-textMuted'}`}>
                      <span>{entry.objectsCollectedCount} objects</span>
                      {entry.rareObjectsCount > 0 && (
                        <span className={isMe ? 'font-bold' : 'text-loot font-bold'}>★ {entry.rareObjectsCount} rare</span>
                      )}
                      {entry.securityScanCleared && (
                        <span className={`flex items-center gap-0.5 font-bold ${isMe ? '' : 'text-mirage-success'}`}>
                          <ShieldCheck className="w-2.5 h-2.5" /> SCAN CLEARED
                        </span>
                      )}
                    </div>
                  </div>

                  <span className="font-type text-[15px] shrink-0">{entry.score}</span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </PageTransition>
  );
}
