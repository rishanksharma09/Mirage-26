import React from 'react';
import { motion } from 'framer-motion';
import {
  Trophy,
  Crown,
  Medal,
  ShieldCheck,
  Package,
  TrendingUp,
} from 'lucide-react';
import { useGame } from '../context/GameContext';
import { PageTransition } from '../components/ui/shared';

export function LeaderboardPage() {
  const { leaderboard, team } = useGame();

  const top3 = leaderboard.slice(0, 3);
  const remaining = leaderboard.slice(3);

  // Podium order: 2nd (left), 1st (center, tallest), 3rd (right)
  const rank1 = top3[0];
  const rank2 = top3[1];
  const rank3 = top3[2];

  return (
    <PageTransition>
      <div className="space-y-4 pb-6">
        {/* Header */}
        <div className="flex items-center justify-between pt-1 pb-1">
          <div className="flex items-center space-x-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h1 className="text-lg font-display font-bold text-mirage-text">
              Live Standings
            </h1>
          </div>
          <span className="text-[10px] font-semibold text-emerald-400 flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            REAL-TIME
          </span>
        </div>

        {/* 1. PREMIUM TOP 3 PODIUM */}
        <div className="bg-mirage-surface rounded-2xl p-4 border border-mirage-border shadow-card relative overflow-hidden">
          <div className="text-[10px] font-semibold text-mirage-textMuted uppercase tracking-wider text-center mb-3">
            CAMPUS HEIST PODIUM
          </div>

          <div className="grid grid-cols-3 gap-2 items-end pt-4 pb-2">
            {/* Rank 2 (Silver) */}
            {rank2 && (
              <div
                className={`flex flex-col items-center text-center p-2.5 rounded-xl border ${
                  team?.id === rank2.teamId
                    ? 'bg-mirage-accent/10 border-mirage-accent'
                    : 'bg-mirage-bgAlt/60 border-mirage-border'
                }`}
              >
                <div className="w-7 h-7 rounded-full bg-slate-400/20 border border-slate-400/40 text-slate-300 font-bold text-xs flex items-center justify-center mb-1.5 shadow">
                  2
                </div>
                <div className="text-xs font-bold text-mirage-text truncate max-w-full">
                  {rank2.teamName}
                </div>
                <div className="text-sm font-black font-display text-slate-300 mt-0.5">
                  {rank2.score}
                </div>
                <div className="text-[9px] text-mirage-textMuted">
                  {rank2.objectsCollectedCount} relics
                </div>
              </div>
            )}

            {/* Rank 1 (Gold - Elevated) */}
            {rank1 && (
              <div
                className={`flex flex-col items-center text-center p-3 rounded-xl border relative -mt-3 shadow-glowGold ${
                  team?.id === rank1.teamId
                    ? 'bg-amber-500/15 border-amber-400'
                    : 'bg-amber-500/10 border-amber-500/40'
                }`}
              >
                <div className="absolute -top-3">
                  <Crown className="w-6 h-6 text-amber-400 fill-amber-400 animate-bounce" />
                </div>
                <div className="w-8 h-8 rounded-full bg-amber-400 text-black font-black text-sm flex items-center justify-center mb-1.5 shadow-lg mt-1">
                  1
                </div>
                <div className="text-xs font-black text-amber-300 truncate max-w-full">
                  {rank1.teamName}
                </div>
                <div className="text-base font-black font-display text-amber-400 mt-0.5">
                  {rank1.score}
                </div>
                <div className="text-[9px] text-amber-400/80 font-semibold">
                  {rank1.objectsCollectedCount} relics
                </div>
              </div>
            )}

            {/* Rank 3 (Bronze) */}
            {rank3 && (
              <div
                className={`flex flex-col items-center text-center p-2.5 rounded-xl border ${
                  team?.id === rank3.teamId
                    ? 'bg-mirage-accent/10 border-mirage-accent'
                    : 'bg-mirage-bgAlt/60 border-mirage-border'
                }`}
              >
                <div className="w-7 h-7 rounded-full bg-amber-700/30 border border-amber-600/40 text-amber-500 font-bold text-xs flex items-center justify-center mb-1.5 shadow">
                  3
                </div>
                <div className="text-xs font-bold text-mirage-text truncate max-w-full">
                  {rank3.teamName}
                </div>
                <div className="text-sm font-black font-display text-amber-500 mt-0.5">
                  {rank3.score}
                </div>
                <div className="text-[9px] text-mirage-textMuted">
                  {rank3.objectsCollectedCount} relics
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2. REMAINING TEAMS LIST */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-mirage-textMuted uppercase tracking-wider px-1">
            All Competing Cells
          </div>

          <div className="space-y-1.5">
            {leaderboard.map((entry) => {
              const isMe = team?.id === entry.teamId;

              return (
                <div
                  key={entry.teamId}
                  className={`p-3 rounded-xl border flex items-center justify-between transition ${
                    isMe
                      ? 'bg-mirage-accent/10 border-mirage-accent shadow-glow'
                      : 'bg-mirage-surface border-mirage-border'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    <span
                      className={`w-6 text-center font-mono font-bold text-xs ${
                        entry.rank === 1
                          ? 'text-amber-400'
                          : entry.rank === 2
                          ? 'text-slate-300'
                          : entry.rank === 3
                          ? 'text-amber-500'
                          : 'text-mirage-textMuted'
                      }`}
                    >
                      #{entry.rank}
                    </span>

                    <div>
                      <div className="flex items-center space-x-1.5">
                        <span className={`text-xs font-bold ${isMe ? 'text-mirage-accent' : 'text-mirage-text'}`}>
                          {entry.teamName}
                        </span>
                        {isMe && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-mirage-accent text-black font-black uppercase tracking-wider">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-mirage-textMuted flex items-center gap-2 mt-0.5">
                        <span>{entry.objectsCollectedCount} relics</span>
                        {entry.rareObjectsCount > 0 && (
                          <span className="text-amber-400 font-semibold">
                            ★ {entry.rareObjectsCount} rare
                          </span>
                        )}
                        {entry.securityScanCleared && (
                          <span className="text-emerald-400 flex items-center gap-0.5 font-semibold">
                            <ShieldCheck className="w-2.5 h-2.5" /> COS Clear
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-sm font-black font-display text-mirage-text">
                      {entry.score}
                    </div>
                    <div className="text-[9px] text-mirage-textMuted uppercase">PTS</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}

