import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Box } from 'lucide-react';
import { useGame, CollectionRecord } from '../context/GameContext';
import { RarityBadge, EmptyState, PageTransition, PageHeader } from '../components/ui/shared';
import { ModelViewer3D } from '../components/ModelViewer3D';

const TILTS = ['', 'rotate-1', '-rotate-1', 'rotate-[0.5deg]'];
const evidenceNo = (i: number) => `EV-${String(i + 1).padStart(3, '0')}`;
const timeOf = (ts: number | string) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Outline of a crate: placeholder art on the evidence tag. */
function CrateIcon({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" className={className}>
      <path d="M12 2 21 7v10l-9 5-9-5V7z" />
      <path d="M12 22V12M21 7l-9 5-9-5" />
    </svg>
  );
}

export function InventoryPage() {
  const { collectionHistory, totalTargets } = useGame();
  const [selectedRelic, setSelectedRelic] = useState<CollectionRecord | null>(null);

  // Summary counts
  const totalObjects = collectionHistory.length;
  const commonCount = collectionHistory.filter((c) => c.rarity === 'common').length;
  const uncommonCount = collectionHistory.filter((c) => c.rarity === 'uncommon').length;
  const rareCount = collectionHistory.filter((c) => c.rarity === 'rare').length;
  const stillOut = Math.max(0, (totalTargets || 0) - totalObjects);
  const selectedIndex = selectedRelic ? collectionHistory.findIndex((c) => c.targetId === selectedRelic.targetId) : -1;

  return (
    <PageTransition>
      <div className="space-y-4 pb-6">
        <PageHeader file="FILE 03" title="Loot Vault" right={<>{totalObjects} SECURED</>} />

        {/* 1. Summary */}
        <div className="grid grid-cols-4 border border-mirage-border">
          <div className="p-2 border-r border-mirage-border">
            <div className="label !tracking-[0.15em]">TOTAL</div>
            <div className="font-display text-2xl leading-tight">{totalObjects}</div>
          </div>
          <div className="p-2 border-r border-mirage-border">
            <div className="label !tracking-[0.15em]">COMMON</div>
            <div className="font-display text-2xl leading-tight">{commonCount}</div>
          </div>
          <div className="p-2 border-r border-mirage-border">
            <div className="label !tracking-[0.1em] !text-intel">UNCOMMON</div>
            <div className="font-display text-2xl leading-tight text-intel">{uncommonCount}</div>
          </div>
          <div className="p-2">
            <div className="label !tracking-[0.15em] !text-loot">RARE</div>
            <div className="font-display text-2xl leading-tight text-loot">{rareCount}</div>
          </div>
        </div>

        {/* 2. Evidence grid */}
        {totalObjects === 0 ? (
          <EmptyState
            icon={<Box className="w-7 h-7" />}
            title="Vault empty"
            description="Explore the campus, follow your leads, and secure objects in AR to fill the vault."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 pt-1">
            {collectionHistory.map((relic, i) => (
              <motion.button
                key={relic.targetId}
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => setSelectedRelic(relic)}
                className={`paper text-left flex flex-col border-[3px] ${relic.rarity === 'rare' ? 'border-loot' : 'border-paper'} ${
                  TILTS[i % TILTS.length]
                }`}
              >
                <div className="relative w-full aspect-[4/3] bg-paper-dim flex items-center justify-center text-ink-muted">
                  <CrateIcon className="w-11 h-11" />
                  <span className="absolute top-2 left-2">
                    <RarityBadge rarity={relic.rarity} />
                  </span>
                  <span className="absolute bottom-1.5 right-2 text-[9px] tracking-[0.1em] text-ink-muted">{evidenceNo(i)}</span>
                </div>
                <div className="p-2.5 w-full space-y-0.5">
                  <h3 className="font-display text-[17px] leading-tight uppercase truncate">{relic.modelName}</h3>
                  <div className="font-type text-[11px] text-ink-muted truncate">{relic.targetName}</div>
                  <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-dashed border-paper-line text-[10px] font-bold">
                    <span className="text-alarm-dark">+{relic.points} PTS</span>
                    <span className="text-ink-muted">{timeOf(relic.collectedAt)}</span>
                  </div>
                </div>
              </motion.button>
            ))}
            {stillOut > 0 && (
              <div className="border border-dashed border-mirage-borderLight flex items-center justify-center text-center p-3 text-[10px] tracking-[0.2em] text-mirage-textMuted min-h-[120px]">
                {stillOut} TARGET{stillOut === 1 ? '' : 'S'}
                <br />
                STILL OUT THERE
              </div>
            )}
          </div>
        )}

        {/* 3. Inspection (3D viewer) */}
        <AnimatePresence>
          {selectedRelic && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 animate-fade-in select-none">
              <motion.div
                role="dialog"
                aria-label={selectedRelic.modelName}
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                className={`paper relative w-full max-w-sm p-4 space-y-3 border-t-[6px] ${
                  selectedRelic.rarity === 'rare' ? 'border-loot' : 'border-ink'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="label !tracking-[0.2em]">EVIDENCE {selectedIndex >= 0 ? evidenceNo(selectedIndex) : ''}</span>
                      <RarityBadge rarity={selectedRelic.rarity} />
                    </div>
                    <h2 className="font-display text-[28px] leading-tight uppercase mt-1">{selectedRelic.modelName}</h2>
                    <div className="font-type text-[13px] text-ink-muted">Recovered at {selectedRelic.targetName}</div>
                  </div>
                  <button
                    onClick={() => setSelectedRelic(null)}
                    aria-label="Close"
                    className="w-11 h-11 shrink-0 flex items-center justify-center bg-ink text-paper"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* 3D viewport */}
                <div className="w-full h-56 bg-ink relative overflow-hidden">
                  <ModelViewer3D modelPath={selectedRelic.modelPath} />
                  <div className="absolute bottom-2 left-2 text-[9px] tracking-[0.1em] uppercase text-paper/80 bg-black/50 px-2 py-0.5">
                    Drag to rotate · Pinch to zoom
                  </div>
                </div>

                <div className="grid grid-cols-2 border border-paper-line">
                  <div className="p-2.5 border-r border-paper-line">
                    <div className="label !tracking-[0.15em]">BOUNTY</div>
                    <div className="font-display text-xl text-alarm-dark">+{selectedRelic.points} PTS</div>
                  </div>
                  <div className="p-2.5">
                    <div className="label !tracking-[0.15em]">SECURED AT</div>
                    <div className="font-display text-xl">{timeOf(selectedRelic.collectedAt)}</div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="label !tracking-[0.2em]">DECRYPTED CLUE</div>
                  <p className="font-type text-[14px] leading-snug">{selectedRelic.clueText}</p>
                </div>

                <button onClick={() => setSelectedRelic(null)} className="btn btn-ink w-full">
                  Close file
                </button>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </PageTransition>
  );
}
