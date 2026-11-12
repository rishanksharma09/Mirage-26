import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Package,
  Sparkles,
  X,
  Clock,
  HelpCircle,
  Box,
  Layers,
} from 'lucide-react';
import { useGame, CollectionRecord } from '../context/GameContext';
import { RarityBadge, EmptyState, PageTransition } from '../components/ui/shared';
import { ModelViewer3D } from '../components/ModelViewer3D';

export function InventoryPage() {
  const { collectionHistory, team } = useGame();
  const [selectedRelic, setSelectedRelic] = useState<CollectionRecord | null>(null);

  // Summary counts
  const totalObjects = collectionHistory.length;
  const totalPoints = collectionHistory.reduce((sum, c) => sum + c.points, 0);
  const commonCount = collectionHistory.filter((c) => c.rarity === 'common').length;
  const uncommonCount = collectionHistory.filter((c) => c.rarity === 'uncommon').length;
  const rareCount = collectionHistory.filter((c) => c.rarity === 'rare').length;

  return (
    <PageTransition>
      <div className="space-y-4 pb-6">
        {/* Header */}
        <div className="flex items-center justify-between pt-1 pb-1">
          <div className="flex items-center space-x-2">
            <Package className="w-5 h-5 text-mirage-accent" />
            <h1 className="text-lg font-display font-bold text-mirage-text">
              Loot Vault
            </h1>
          </div>
          <span className="text-[10px] font-semibold text-mirage-textMuted uppercase tracking-wider px-2 py-0.5 rounded bg-mirage-surface border border-mirage-border">
            {totalObjects} COLLECTED
          </span>
        </div>

        {/* 1. Summary Statistics Bar */}
        <div className="bg-mirage-surface rounded-xl p-3 border border-mirage-border shadow-card">
          <div className="grid grid-cols-4 divide-x divide-mirage-border/80 text-center">
            <div className="px-1">
              <div className="text-[9px] font-semibold text-mirage-textMuted uppercase">TOTAL</div>
              <div className="text-sm font-bold text-mirage-text mt-0.5">{totalObjects}</div>
            </div>
            <div className="px-1">
              <div className="text-[9px] font-semibold text-slate-400 uppercase">COMMON</div>
              <div className="text-sm font-bold text-slate-300 mt-0.5">{commonCount}</div>
            </div>
            <div className="px-1">
              <div className="text-[9px] font-semibold text-blue-400 uppercase">UNCOMMON</div>
              <div className="text-sm font-bold text-blue-400 mt-0.5">{uncommonCount}</div>
            </div>
            <div className="px-1">
              <div className="text-[9px] font-semibold text-amber-400 uppercase">RARE</div>
              <div className="text-sm font-bold text-amber-400 mt-0.5">{rareCount}</div>
            </div>
          </div>
        </div>

        {/* 2. Collectibles Grid */}
        {totalObjects === 0 ? (
          <EmptyState
            icon={<Box className="w-6 h-6 text-mirage-textMuted" />}
            title="Loot Vault Empty"
            description="Explore the campus, follow clues, and scan 3D relics in AR to fill your vault."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {collectionHistory.map((relic) => {
              const borderStyles =
                relic.rarity === 'rare'
                  ? 'border-purple-500/30 hover:border-purple-500/50'
                  : relic.rarity === 'uncommon'
                  ? 'border-blue-500/25 hover:border-blue-500/40'
                  : 'border-mirage-border hover:border-mirage-borderLight';

              return (
                <motion.div
                  key={relic.targetId}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setSelectedRelic(relic)}
                  className={`bg-mirage-surface rounded-2xl border ${borderStyles} overflow-hidden shadow-card cursor-pointer transition flex flex-col justify-between`}
                >
                  {/* Visual Preview Box */}
                  <div className="relative w-full aspect-square bg-mirage-bgAlt/80 flex flex-col items-center justify-center p-3 border-b border-mirage-border/40">
                    <div className="w-12 h-12 rounded-2xl bg-mirage-surface/80 border border-mirage-border flex items-center justify-center text-mirage-accent mb-1 shadow-inner">
                      <Box className="w-6 h-6" />
                    </div>
                    <span className="text-[10px] text-mirage-textMuted text-center font-mono truncate max-w-full">
                      3D HOLOGRAM
                    </span>

                    {/* Corner Rarity Tag */}
                    <div className="absolute top-2 left-2">
                      <RarityBadge rarity={relic.rarity} />
                    </div>
                  </div>

                  {/* Card Info */}
                  <div className="p-3 space-y-1">
                    <h3 className="text-xs font-bold text-mirage-text truncate">
                      {relic.modelName}
                    </h3>
                    <div className="text-[10px] text-mirage-textMuted truncate">
                      {relic.targetName}
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-mirage-border/40 text-[10px]">
                      <span className="font-bold text-emerald-400">+{relic.points} PTS</span>
                      <span className="text-mirage-textDim">
                        {new Date(relic.collectedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* 3. Detail Inspection Modal (3D WebGL Viewer) */}
        <AnimatePresence>
          {selectedRelic && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in select-none">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className="relative w-full max-w-sm rounded-2xl bg-mirage-surface border border-mirage-border shadow-2xl p-5 overflow-hidden space-y-4"
              >
                {/* Header with Close */}
                <div className="flex items-start justify-between">
                  <div>
                    <RarityBadge rarity={selectedRelic.rarity} size="md" />
                    <h2 className="text-base font-display font-black text-mirage-text mt-1.5">
                      {selectedRelic.modelName}
                    </h2>
                    <div className="text-[11px] text-mirage-textMuted">
                      Recovered at {selectedRelic.targetName}
                    </div>
                  </div>
                  <button
                    onClick={() => setSelectedRelic(null)}
                    className="p-1.5 rounded-lg bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* 3D Interactive Viewport */}
                <div className="w-full h-56 rounded-xl bg-mirage-bg border border-mirage-border overflow-hidden relative">
                  <ModelViewer3D modelPath={selectedRelic.modelPath} />
                  <div className="absolute bottom-2 left-2 text-[9px] text-mirage-textMuted bg-mirage-surface/80 px-2 py-0.5 rounded border border-mirage-border">
                    Drag to rotate · Pinch to zoom
                  </div>
                </div>

                {/* Stats Breakdown */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-mirage-bgAlt border border-mirage-border">
                    <div className="text-[10px] text-mirage-textMuted uppercase">Bounty Credited</div>
                    <div className="text-sm font-bold text-emerald-400 mt-0.5">
                      +{selectedRelic.points} PTS
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-mirage-bgAlt border border-mirage-border">
                    <div className="text-[10px] text-mirage-textMuted uppercase">Acquisition Time</div>
                    <div className="text-sm font-bold text-mirage-text mt-0.5">
                      {new Date(selectedRelic.collectedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                </div>

                {/* Riddle Solved */}
                <div className="p-3 rounded-lg bg-mirage-bgAlt border border-mirage-border space-y-1">
                  <div className="text-[10px] font-semibold text-mirage-accent uppercase flex items-center gap-1">
                    <HelpCircle className="w-3 h-3" />
                    <span>Decrypted Clue:</span>
                  </div>
                  <p className="text-[11px] text-mirage-textSecondary italic leading-relaxed">
                    "{selectedRelic.clueText}"
                  </p>
                </div>

                <button
                  onClick={() => setSelectedRelic(null)}
                  className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider bg-mirage-surfaceAlt hover:bg-mirage-surfaceHover border border-mirage-border text-slate-200 transition"
                >
                  CLOSE INSPECTOR
                </button>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </PageTransition>
  );
}

