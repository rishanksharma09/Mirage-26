import React from 'react';
import { Trophy, CheckCircle2, AlertCircle } from 'lucide-react';
import { LeaderboardEntry } from '@mirage/shared';

interface LeaderboardViewProps {
  standings: LeaderboardEntry[];
  currentTeamId?: string;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  standings,
  currentTeamId,
}) => {
  return (
    <div className="space-y-3 font-mono select-none">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-heist-accent uppercase tracking-wider flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-heist-warning" />
          CAMPUS HEIST STANDINGS
        </span>
        <span className="text-[10px] text-heist-neon font-bold flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-heist-neon animate-ping" />
          LIVE
        </span>
      </div>

      <div className="space-y-2">
        {standings.length === 0 ? (
          <div className="glass-panel p-8 text-center rounded-2xl border border-heist-border text-xs text-heist-textMuted">
            Synchronizing team telemetry with ORACLE network...
          </div>
        ) : (
          standings.map((entry) => {
            const isMe = entry.teamId === currentTeamId;

            return (
              <div
                key={entry.teamId}
                className={`p-3.5 rounded-xl border flex items-center justify-between transition ${
                  isMe
                    ? 'glass-panel-glow border-heist-accent/70 bg-heist-surface'
                    : 'glass-panel border-heist-border bg-heist-surface/50'
                }`}
              >
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs ${
                      entry.rank === 1
                        ? 'bg-amber-400 text-black shadow-lg shadow-amber-400/20'
                        : entry.rank === 2
                        ? 'bg-slate-300 text-black'
                        : entry.rank === 3
                        ? 'bg-amber-700 text-white'
                        : 'bg-heist-surface border border-heist-border text-slate-300'
                    }`}
                  >
                    #{entry.rank}
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                      {entry.teamName}
                      {isMe && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-heist-accent/20 text-heist-accent font-bold">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-heist-textMuted flex items-center gap-2 mt-0.5">
                      <span>{entry.objectsCollectedCount} Relics</span>
                      {entry.rareObjectsCount > 0 && (
                        <span className="text-pink-400 font-bold">({entry.rareObjectsCount} Rare)</span>
                      )}
                      <span>•</span>
                      {entry.securityScanCleared ? (
                        <span className="text-heist-neon flex items-center gap-0.5 text-[9px]">
                          <CheckCircle2 className="w-2.5 h-2.5" /> COS
                        </span>
                      ) : (
                        <span className="text-heist-textMuted text-[9px]">COS Pending</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-sm font-black text-heist-accent">{entry.score}</div>
                  <div className="text-[9px] text-heist-textMuted">PTS</div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

