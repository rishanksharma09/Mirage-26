import { Lock, Sparkles } from 'lucide-react';
import { MAX_ACTIVE_CLUES } from '@mirage/shared';
import { useGame, ClueView } from '../context/GameContext';
import { RarityBadge, EmptyState, PageTransition, PageHeader } from '../components/ui/shared';

const pad = (n: number) => n.toString().padStart(2, '0');
const NO_HINT = 'No hint for this one. Explore the campus!';
// Slight, stable tilt per card so the board looks pinned by hand
const TILTS = ['-rotate-1', 'rotate-[0.8deg]', '-rotate-[0.6deg]', 'rotate-[0.4deg]'];

function ClueOrigin({ clue }: { clue: ClueView }) {
  return (
    <span>
      {clue.source ? (
        <>
          From <strong className="font-bold">{clue.source.model?.name}</strong>
        </>
      ) : (
        'Starting lead'
      )}
    </span>
  );
}

/**
 * An active clue shows only the location hint. The place's name and the object's
 * question stay hidden: the question appears when the team finds the object with the camera.
 */
function ActiveClueCard({ clue, index }: { clue: ClueView; index: number }) {
  const { hint } = clue;
  const rare = hint.rarity === 'rare';

  return (
    <article className={`paper relative p-4 pt-5 space-y-3 ${TILTS[index % TILTS.length]} ${rare ? 'border-t-[6px] border-loot' : ''}`}>
      {!rare && <span className="tape" aria-hidden="true" />}
      <div className="flex items-center justify-between gap-2">
        <span className={`label !tracking-[0.2em] font-bold ${rare ? '!text-loot-dark' : ''}`}>EXHIBIT #{pad(clue.number)}</span>
        <RarityBadge rarity={hint.rarity} showPoints={hint.points} />
      </div>

      <p className="font-type text-[17px] leading-[1.35] text-ink">{hint.hint || NO_HINT}</p>

      <div className="pt-2 border-t border-dashed border-paper-line flex items-center justify-between gap-2 text-[10px] tracking-[0.1em] uppercase text-ink-muted">
        <ClueOrigin clue={clue} />
        <span className="text-right">
          Target: <strong className="font-bold text-ink">{hint.modelName}</strong>
        </span>
      </div>
      <div className="text-[11px] text-ink-muted">
        <strong className="text-ink">Next step:</strong> work out the place and head there with your camera open (OPEN CAMERA on the Brief
        page). Keep it open on the way: you can find other objects by chance.
      </div>
    </article>
  );
}

/** A solved clue: the team has been there, so the place's name can be shown. */
function CollectedClueCard({ clue }: { clue: ClueView }) {
  const { hint, found } = clue;
  return (
    <article className="relative bg-paper-dark text-ink p-3.5 space-y-1.5 overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <span className="label !tracking-[0.2em]">#{pad(clue.number)}</span>
        <RarityBadge rarity={hint.rarity} />
      </div>
      <div className="font-display text-xl uppercase leading-tight pr-24 truncate">{found?.location ?? 'Found'}</div>
      <p className="font-type text-[13px] text-ink-muted line-clamp-2 line-through decoration-paper-line pr-16">
        {hint.hint || NO_HINT}
      </p>
      <div className="text-[10px] uppercase tracking-[0.1em] text-ink-muted flex items-center justify-between gap-2 pt-1.5 border-t border-dashed border-paper-line">
        <ClueOrigin clue={clue} />
        <span>
          Captured: <strong className="font-bold text-ink">{hint.modelName}</strong>
        </span>
      </div>
      <span className="stamp absolute right-3 top-7 text-alarm text-[22px]" aria-label="Collected">
        SECURED
      </span>
    </article>
  );
}

export function CluesPage() {
  const { clues, activeClues, team, totalTargets, gameStatus } = useGame();

  // Newest first
  const active = [...activeClues].reverse();
  const collected = clues.filter((c) => c.clue.status === 'collected').reverse();
  const allObjectsCollected = !!team && totalTargets > 0 && team.collectedTargetIds.length >= totalTargets;
  const openSlots = Math.max(0, MAX_ACTIVE_CLUES - activeClues.length);

  return (
    <PageTransition>
      <div className="space-y-5 pb-6">
        <PageHeader
          file="FILE 02"
          title="Evidence Board"
          right={
            <>
              {activeClues.length} OF {MAX_ACTIVE_CLUES}
              <br />
              LEADS
            </>
          }
        />

        {activeClues.length >= MAX_ACTIVE_CLUES && (
          <div className="border-l-4 border-hot bg-mirage-surface px-3 py-2.5 text-[11px] text-mirage-textSecondary leading-relaxed">
            <strong className="text-hot">ALL 3 CLUE SLOTS FULL.</strong> Any object you find still earns points, but you get a new clue
            only after solving one of these.
          </div>
        )}

        {gameStatus === 'not_started' ? (
          <EmptyState
            icon={<Lock className="w-7 h-7" />}
            title="Classified"
            description="Your leads are declassified the moment the organisers start the heist."
          />
        ) : active.length > 0 ? (
          <div className="space-y-5 pt-2">
            {active.map((clue, i) => (
              <ActiveClueCard key={clue.clue.targetId} clue={clue} index={i} />
            ))}
            {!allObjectsCollected &&
              Array.from({ length: openSlots }).map((_, i) => (
                <div
                  key={`slot-${i}`}
                  className="border border-dashed border-mirage-borderLight min-h-[64px] flex items-center justify-center text-center px-4 text-[10px] tracking-[0.2em] text-mirage-textMuted"
                >
                  EMPTY SLOT · COLLECT ANY OBJECT TO GET A NEW CLUE
                </div>
              ))}
          </div>
        ) : allObjectsCollected ? (
          <EmptyState
            icon={<Sparkles className="w-7 h-7" />}
            title="Vault cleaned out"
            description="Your crew has secured every object on campus."
          />
        ) : (
          <EmptyState
            icon={<Sparkles className="w-7 h-7" />}
            title="No active leads"
            description="Keep exploring with your camera open. Any object you find still counts and can give you a new clue."
          />
        )}

        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between border-b border-dashed border-mirage-border pb-2">
            <h2 className="label !text-mirage-text">CLOSED CASES</h2>
            <span className="label">{collected.length} SOLVED</span>
          </div>

          {collected.length === 0 ? (
            <div className="border border-dashed border-mirage-borderLight p-6 text-center">
              <div className="font-display text-lg uppercase text-mirage-textSecondary">Nothing solved yet</div>
              <p className="font-type text-[13px] text-mirage-textMuted mt-1">Collect a clue's object with the camera and it will be filed here.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {collected.map((clue) => (
                <CollectedClueCard key={clue.clue.targetId} clue={clue} />
              ))}
            </div>
          )}
        </section>
      </div>
    </PageTransition>
  );
}
