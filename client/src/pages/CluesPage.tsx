import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  HelpCircle,
  Lightbulb,
  CheckCircle2,
  ChevronRight,
  Sparkles,
  Lock,
} from 'lucide-react';
import { useGame } from '../context/GameContext';
import { RarityBadge, EmptyState, PageTransition } from '../components/ui/shared';

export function CluesPage() {
  const {
    currentTarget,
    currentClueNumber,
    hintRevealed,
    revealHint,
    clueHistory,
  } = useGame();

  const formattedClueNum = currentClueNumber.toString().padStart(2, '0');

  return (
    <PageTransition>
      <div className="space-y-4 pb-6">
        {/* Page Header */}
        <div className="flex items-center justify-between pt-1 pb-1">
          <div className="flex items-center space-x-2">
            <FileText className="w-5 h-5 text-mirage-accent" />
            <h1 className="text-lg font-display font-bold text-mirage-text">
              Clues & Field Intel
            </h1>
          </div>
          <span className="text-[10px] font-semibold text-mirage-textMuted uppercase tracking-wider px-2 py-0.5 rounded bg-mirage-surface border border-mirage-border">
            CLUE #{formattedClueNum} ACTIVE
          </span>
        </div>

        {/* 1. CURRENT CLUE CARD */}
        {currentTarget ? (
          <div className="bg-mirage-surface rounded-2xl p-5 border border-mirage-border shadow-card relative overflow-hidden space-y-4">
            {/* Top header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-mirage-accent animate-pulse" />
                <span className="text-[10px] font-black tracking-widest uppercase text-mirage-accent">
                  CURRENT CLUE #{formattedClueNum}
                </span>
              </div>
              <RarityBadge rarity={currentTarget.rarity} showPoints={currentTarget.points} />
            </div>

            {/* Target Location Codename */}
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-mirage-textMuted mb-0.5">
                Target Sector / Location
              </div>
              <div className="text-base font-display font-bold text-mirage-text">
                {currentTarget.location}
              </div>
            </div>

            {/* Clue Riddle Text (Prominent) */}
            <div className="p-4 rounded-xl bg-mirage-bgAlt border-l-2 border-l-mirage-accent border-y border-r border-mirage-border space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-mirage-accent flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5" />
                <span>DECRYPTION RIDDLE:</span>
              </div>
              <p className="text-sm text-slate-100 font-medium leading-relaxed italic">
                "{currentTarget.question}"
              </p>
            </div>

            {/* Hint Section */}
            <div>
              {!hintRevealed ? (
                <button
                  onClick={revealHint}
                  className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs uppercase tracking-wider bg-mirage-surfaceAlt hover:bg-mirage-surfaceHover border border-mirage-borderLight text-mirage-textSecondary hover:text-mirage-text flex items-center justify-center space-x-2 transition"
                >
                  <Lightbulb className="w-4 h-4 text-amber-400" />
                  <span>REVEAL TACTICAL HINT</span>
                </button>
              ) : (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="p-3.5 rounded-xl bg-amber-500/8 border border-amber-500/25 space-y-1"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>TACTICAL LOCATION HINT:</span>
                  </div>
                  <p className="text-xs text-amber-200/90 leading-relaxed font-medium">
                    "{currentTarget.hint || 'Examine campus landmarks surrounding this zone.'}"
                  </p>
                </motion.div>
              )}
            </div>

            {/* Expected Relic Preview Note */}
            <div className="flex items-center justify-between text-[11px] pt-1 text-mirage-textMuted border-t border-mirage-border/60">
              <span>Awaiting 3D Relic:</span>
              <span className="font-semibold text-mirage-text">{currentTarget.model?.name}</span>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<Sparkles className="w-6 h-6 text-mirage-accent" />}
            title="All Clues Completed!"
            description="Your team has decoded every available clue on campus."
          />
        )}

        {/* 2. CLUE HISTORY SECTION */}
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-black uppercase tracking-wider text-mirage-textMuted">
              Decrypted Clue History
            </h2>
            <span className="text-[10px] text-mirage-textMuted font-mono">
              {clueHistory.length} SOLVED
            </span>
          </div>

          {clueHistory.length === 0 ? (
            <div className="bg-mirage-surface rounded-xl p-6 text-center border border-mirage-border">
              <Lock className="w-8 h-8 mx-auto text-mirage-textMuted mb-2 opacity-60" />
              <div className="text-xs font-semibold text-mirage-textSecondary">
                No previous clues solved yet
              </div>
              <p className="text-[10px] text-mirage-textMuted mt-0.5">
                Decipher your active clue and find the collectible in AR to build your history.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {[...clueHistory].reverse().map((clue) => (
                <div
                  key={clue.targetId}
                  className="bg-mirage-surface rounded-xl p-3.5 border border-mirage-border space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span className="text-[10px] font-mono font-bold text-mirage-accent">
                        #{clue.clueNumber.toString().padStart(2, '0')}
                      </span>
                      <span className="text-xs font-bold text-mirage-text">
                        {clue.location}
                      </span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <RarityBadge rarity={clue.rarity} />
                      <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        +{clue.points}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-mirage-textMuted line-clamp-2 italic leading-relaxed">
                    "{clue.text}"
                  </p>

                  <div className="text-[10px] text-mirage-textSecondary flex items-center justify-between pt-1 border-t border-mirage-border/40">
                    <span>Artifact Captured:</span>
                    <strong className="text-slate-200">{clue.modelName}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}

