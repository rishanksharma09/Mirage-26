import React from 'react';
import { Package, Sparkles, Trophy, Award } from 'lucide-react';
import { HeistTarget } from '@mirage/shared';

interface LootInventoryProps {
  allTargets: HeistTarget[];
  collectedTargetIds: string[];
  totalScore: number;
}

export const LootInventory: React.FC<LootInventoryProps> = ({
  allTargets,
  collectedTargetIds,
  totalScore,
}) => {
  const collectedTargets = allTargets.filter((t) => collectedTargetIds.includes(t.id));

  const commonCount = collectedTargets.filter((t) => t.rarity === 'common').length;
  const uncommonCount = collectedTargets.filter((t) => t.rarity === 'uncommon').length;
  const rareCount = collectedTargets.filter((t) => t.rarity === 'rare').length;

  return (
    <div className="space-y-4 font-mono select-none">
      {/* Overview Cards */}
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="glass-panel p-3 rounded-xl border border-heist-border">
          <div className="text-[10px] text-heist-textMuted uppercase">COMMON</div>
          <div className="text-base font-black text-slate-100 mt-0.5">{commonCount}</div>
        </div>
        <div className="glass-panel p-3 rounded-xl border border-heist-border">
          <div className="text-[10px] text-amber-400 uppercase">UNCOMMON</div>
          <div className="text-base font-black text-amber-300 mt-0.5">{uncommonCount}</div>
        </div>
        <div className="glass-panel p-3 rounded-xl border border-heist-border">
          <div className="text-[10px] text-pink-400 uppercase">RARE</div>
          <div className="text-base font-black text-pink-400 mt-0.5">{rareCount}</div>
        </div>
      </div>

      {/* Loot List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-heist-textMuted uppercase tracking-wider">
            CLAIMED 3D HEIST RELICS ({collectedTargets.length})
          </span>
          <span className="text-[11px] font-black text-heist-neon">{totalScore} TOTAL PTS</span>
        </div>

        {collectedTargets.length === 0 ? (
          <div className="glass-panel p-8 text-center rounded-2xl border border-heist-border space-y-2">
            <Package className="w-10 h-10 mx-auto text-heist-textMuted opacity-40 animate-pulse" />
            <h4 className="text-xs font-bold text-slate-200 uppercase">Inventory Empty</h4>
            <p className="text-[11px] text-heist-textMuted leading-relaxed max-w-xs mx-auto">
              Follow location hints, navigate to campus checkpoints, and decrypt 3D models to fill your loot stash.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {collectedTargets.map((item) => (
              <div
                key={item.id}
                className="glass-panel p-3.5 rounded-xl border border-heist-border flex items-center justify-between"
              >
                <div className="flex items-center space-x-3">
                  <div className={`p-2.5 rounded-xl border ${
                    item.rarity === 'rare'
                      ? 'bg-pink-500/15 border-pink-500/40 text-pink-400'
                      : item.rarity === 'uncommon'
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                      : 'bg-heist-accent/15 border-heist-accent/40 text-heist-accent'
                  }`}>
                    {item.rarity === 'rare' ? (
                      <Trophy className="w-4 h-4" />
                    ) : (
                      <Package className="w-4 h-4" />
                    )}
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-100">{item.model?.name || 'Artifact'}</div>
                    <div className="text-[10px] text-heist-textMuted">Found at {item.location}</div>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-xs font-black text-heist-neon">+{item.points}</span>
                  <div className="text-[9px] text-heist-textMuted uppercase">{item.rarity}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

