import { FileText, MapPin, CheckCircle2, Sparkles, Lock, Link2, ScanLine } from 'lucide-react';
import { MAX_ACTIVE_CLUES } from '@mirage/shared';
import { useGame, ClueView } from '../context/GameContext';
import { RarityBadge, EmptyState, PageTransition } from '../components/ui/shared';

const pad = (n: number) => n.toString().padStart(2, '0');
const NO_HINT = 'No hint for this one. Explore the campus!';

function ClueOrigin({ clue }: { clue: ClueView }) {
  return (
    <div className="text-[10px] text-mirage-textMuted flex items-center gap-1">
      <Link2 className="w-3 h-3" />
      <span>
        {clue.source ? (
          <>Unlocked from <strong className="text-mirage-textSecondary">{clue.source.model?.name}</strong></>
        ) : (
          'Starting clue'
        )}
      </span>
    </div>
  );
}

/**
 * An active clue shows only the location hint. The place's name and the object's
 * question stay hidden: the question appears when the team finds the object in AR.
 */
function ActiveClueCard({ clue }: { clue: ClueView }) {
  const { hint } = clue;

  return (
    <div className="bg-mirage-surface rounded-2xl p-5 border border-mirage-border shadow-card relative overflow-hidden space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <span className="w-2 h-2 rounded-full bg-mirage-accent animate-pulse" />
          <span className="text-[10px] font-black tracking-widest uppercase text-mirage-accent">
            ACTIVE CLUE #{pad(clue.number)}
          </span>
        </div>
        <RarityBadge rarity={hint.rarity} showPoints={hint.points} />
      </div>

      <div className="p-4 rounded-xl bg-mirage-bgAlt border-l-2 border-l-amber-400 border-y border-r border-mirage-border space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5" />
          <span>LOCATION HINT</span>
        </div>
        <p className="text-sm text-slate-100 font-medium leading-relaxed italic">"{hint.hint || NO_HINT}"</p>
      </div>

      <div className="space-y-1.5">
        <ClueOrigin clue={clue} />
        <div className="text-[10px] text-mirage-textMuted flex items-center gap-1">
          <ScanLine className="w-3 h-3" />
          <span>Find the place, then open the object in AR to get its question.</span>
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] pt-1 text-mirage-textMuted border-t border-mirage-border/60">
        <span>Awaiting 3D Relic:</span>
        <span className="font-semibold text-mirage-text">{hint.modelName}</span>
      </div>
    </div>
  );
}

/** A solved clue: the team has been there, so the place's name can be shown. */
function CollectedClueCard({ clue }: { clue: ClueView }) {
  const { hint, found } = clue;
  return (
    <div className="bg-mirage-surface rounded-xl p-3.5 border border-mirage-border space-y-2 opacity-75">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2 min-w-0">
          <span className="text-[10px] font-mono font-bold text-mirage-accent">#{pad(clue.number)}</span>
          <span className="text-xs font-bold text-mirage-text truncate">{found?.location ?? 'Found'}</span>
        </div>
        <div className="flex items-center space-x-2 shrink-0">
          <RarityBadge rarity={hint.rarity} />
          <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            COLLECTED
          </span>
        </div>
      </div>

      <p className="text-[11px] text-mirage-textMuted line-clamp-2 italic leading-relaxed">"{hint.hint || NO_HINT}"</p>

      <div className="text-[10px] text-mirage-textSecondary flex items-center justify-between pt-1 border-t border-mirage-border/40">
        <ClueOrigin clue={clue} />
        <span>
          Captured: <strong className="text-slate-200">{hint.modelName}</strong>
        </span>
      </div>
    </div>
  );
}

export function CluesPage() {
  const { clues, activeClues, team, totalTargets, gameStatus } = useGame();

  // Newest first
  const active = [...activeClues].reverse();
  const collected = clues.filter((c) => c.clue.status === 'collected').reverse();
  const allObjectsCollected = !!team && totalTargets > 0 && team.collectedTargetIds.length >= totalTargets;

  return (
    <PageTransition>
      <div className="space-y-4 pb-6">
        <div className="flex items-center justify-between pt-1 pb-1">
          <div className="flex items-center space-x-2">
            <FileText className="w-5 h-5 text-mirage-accent" />
            <h1 className="text-lg font-display font-bold text-mirage-text">Clues & Field Intel</h1>
          </div>
          <span className="text-[10px] font-semibold text-mirage-textMuted uppercase tracking-wider px-2 py-0.5 rounded bg-mirage-surface border border-mirage-border">
            {activeClues.length}/{MAX_ACTIVE_CLUES} ACTIVE
          </span>
        </div>

        {activeClues.length >= MAX_ACTIVE_CLUES && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 leading-relaxed">
            Clue slots full. Objects you find still earn points, but new clues unlock only after you solve one of these.
          </div>
        )}

        {gameStatus === 'not_started' ? (
          <EmptyState
            icon={<Lock className="w-6 h-6 text-mirage-accent" />}
            title="Clues Locked"
            description="Your clues unlock the moment the organisers start the heist."
          />
        ) : active.length > 0 ? (
          <div className="space-y-3">
            {active.map((clue) => (
              <ActiveClueCard key={clue.clue.targetId} clue={clue} />
            ))}
          </div>
        ) : allObjectsCollected ? (
          <EmptyState
            icon={<Sparkles className="w-6 h-6 text-mirage-accent" />}
            title="All Objects Secured!"
            description="Your team has collected every object on campus."
          />
        ) : (
          <EmptyState
            icon={<Sparkles className="w-6 h-6 text-mirage-accent" />}
            title="No Active Clues"
            description="Keep exploring campus. Any object you find still counts."
          />
        )}

        <div className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-black uppercase tracking-wider text-mirage-textMuted">Collected Clues</h2>
            <span className="text-[10px] text-mirage-textMuted font-mono">{collected.length} SOLVED</span>
          </div>

          {collected.length === 0 ? (
            <div className="bg-mirage-surface rounded-xl p-6 text-center border border-mirage-border">
              <Lock className="w-8 h-8 mx-auto text-mirage-textMuted mb-2 opacity-60" />
              <div className="text-xs font-semibold text-mirage-textSecondary">No clues solved yet</div>
              <p className="text-[10px] text-mirage-textMuted mt-0.5">Find a clue's object in AR and it will move here.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {collected.map((clue) => (
                <CollectedClueCard key={clue.clue.targetId} clue={clue} />
              ))}
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  );
}
