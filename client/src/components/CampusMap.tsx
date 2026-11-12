import React from 'react';
import { MapPin, Navigation, Compass, CheckCircle2, Lock } from 'lucide-react';
import { HeistTarget } from '@mirage/shared';

interface CampusMapProps {
  currentTarget: HeistTarget | null;
  allTargets: HeistTarget[];
  collectedTargetIds: string[];
  userLat: number | null;
  userLon: number | null;
  distanceMeters: number | null;
}

export const CampusMap: React.FC<CampusMapProps> = ({
  currentTarget,
  allTargets,
  collectedTargetIds,
  userLat,
  userLon,
  distanceMeters,
}) => {
  return (
    <div className="space-y-4 font-mono select-none">
      {/* Tactical Radar Display */}
      <div className="glass-panel p-4 rounded-2xl border border-heist-border space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="text-heist-accent font-bold uppercase flex items-center gap-1.5">
            <Compass className="w-4 h-4 animate-spin-slow" />
            CAMPUS RADAR & TELEMETRY
          </span>
          <span className="text-[10px] text-heist-neon font-bold flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-heist-neon animate-ping" />
            GPS ACTIVE
          </span>
        </div>

        {/* Radar Graphic Canvas */}
        <div className="w-full h-56 bg-heist-surface rounded-xl border border-heist-border relative overflow-hidden flex flex-col items-center justify-center p-4">
          {/* Tactical grid rings */}
          <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#00e5ff_1px,transparent_1px)] [background-size:16px_16px]" />
          <div className="absolute w-44 h-44 rounded-full border border-heist-accent/20 animate-ping-slow pointer-events-none" />
          <div className="absolute w-28 h-28 rounded-full border border-heist-neon/30 pointer-events-none" />

          {/* Central Target Pin */}
          <div className="relative z-10 flex flex-col items-center">
            <div className="p-2.5 rounded-full bg-heist-accent/20 border border-heist-accent shadow-neon animate-bounce">
              <MapPin className="w-6 h-6 text-heist-accent" />
            </div>
            <span className="text-xs font-black text-slate-100 mt-2">
              {currentTarget?.location || 'Target Unassigned'}
            </span>
            <span className="text-[10px] text-heist-accent font-bold mt-0.5">
              {distanceMeters !== null ? `${distanceMeters}m from current sector` : 'Locating satellite fix...'}
            </span>
          </div>

          {/* Bottom GPS coordinate readouts */}
          <div className="absolute bottom-2 left-3 right-3 flex justify-between text-[9px] text-heist-textMuted border-t border-heist-border/40 pt-1.5">
            <span>MY GPS: {userLat?.toFixed(4) || '30.3530'}, {userLon?.toFixed(4) || '76.3650'}</span>
            <span>RADIUS: {currentTarget?.radiusMeters || 20}m</span>
          </div>
        </div>
      </div>

      {/* Campus Target Directory */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-heist-textMuted uppercase tracking-wider">
            CAMPUS CHECKPOINTS ({collectedTargetIds.length}/{allTargets.length || 49})
          </span>
          <span className="text-[10px] text-heist-accent font-bold">MIRAGE NETWORK</span>
        </div>

        <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {allTargets.map((t) => {
            const isCollected = collectedTargetIds.includes(t.id);
            const isCurrent = currentTarget?.id === t.id;

            return (
              <div
                key={t.id}
                className={`p-3 rounded-xl border flex items-center justify-between text-xs transition ${
                  isCurrent
                    ? 'glass-panel-glow border-heist-accent/60 bg-heist-surface'
                    : isCollected
                    ? 'glass-panel border-heist-neon/30 bg-heist-surface/50 opacity-75'
                    : 'glass-panel border-heist-border bg-heist-surface/30'
                }`}
              >
                <div className="flex items-center space-x-2.5">
                  {isCollected ? (
                    <CheckCircle2 className="w-4 h-4 text-heist-neon shrink-0" />
                  ) : isCurrent ? (
                    <Navigation className="w-4 h-4 text-heist-accent shrink-0 animate-pulse" />
                  ) : (
                    <Lock className="w-4 h-4 text-heist-textMuted shrink-0 opacity-40" />
                  )}

                  <div>
                    <div className="font-bold text-slate-100 flex items-center gap-1.5">
                      {t.location}
                      {isCurrent && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-heist-accent/20 text-heist-accent font-bold">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-heist-textMuted">
                      {isCollected
                        ? `Secured: ${t.model?.name}`
                        : isCurrent
                        ? `Hint: "${t.hint || 'Investigate area'}"`
                        : 'Encrypted Objective'}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <span className={`text-xs font-black ${isCollected ? 'text-heist-neon' : 'text-heist-accent'}`}>
                    +{t.points}
                  </span>
                  <div className="text-[9px] text-heist-textMuted">PTS</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

