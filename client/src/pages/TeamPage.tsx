import { LogOut } from 'lucide-react';
import { useGame } from '../context/GameContext';
import { PageTransition, PageHeader } from '../components/ui/shared';
import { ScanProgress, getScanProgress } from '../components/ScanProgress';

export function TeamPage() {
  const { team, logout, myRank, members: registered, player, securityScan } = useGame();

  if (!team) return null;

  const scan = getScanProgress(team, player?.email);
  const scanRunning = securityScan.active;
  const members = registered.map((m) => ({
    name: m.email,
    scanned: scan.checkins.includes(m.email.toLowerCase()),
    role: m.email === player?.email ? (m.isLeader ? 'Team Lead (you)' : 'You') : m.isLeader ? 'Team Lead' : 'Member',
  }));

  return (
    <PageTransition>
      <div className="space-y-5 pb-6">
        <PageHeader
          title="Crew"
          right={
            <button
              onClick={logout}
              className="min-h-[40px] flex items-center gap-1.5 px-2.5 border border-alarm-bright text-mirage-accent hover:bg-alarm hover:text-[#FFF6EC] text-[10px] font-bold tracking-[0.15em] transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>SIGN OUT</span>
            </button>
          }
        />

        {/* 1. Crew file */}
        <div className="paper relative p-4 pt-5 space-y-4 -rotate-[0.6deg]">
          <span className="tape" aria-hidden="true" />
          <div className="flex items-center gap-4">
            <div className="w-16 h-20 shrink-0 bg-paper-dim flex items-center justify-center font-display text-4xl text-ink-muted">
              {team.name.charAt(0)}
            </div>
            <div className="min-w-0">
              <div className="label !tracking-[0.2em]">CREW</div>
              <h2 className="font-display text-[28px] leading-tight uppercase break-words">{team.name}</h2>
              <div className="text-[10px] text-ink-muted mt-0.5 break-all">
                PIN <strong className="font-bold text-ink">{team.code}</strong> · ID {team.id}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 border border-paper-line text-center">
            <div className="p-2 border-r border-paper-line">
              <div className="label !tracking-[0.15em]">LOOT</div>
              <div className="font-display text-2xl">{team.score}</div>
            </div>
            <div className="p-2 border-r border-paper-line">
              <div className="label !tracking-[0.15em]">SECURED</div>
              <div className="font-display text-2xl">{team.collectedTargetIds?.length || 0}</div>
            </div>
            <div className="p-2">
              <div className="label !tracking-[0.15em]">RANK</div>
              <div className="font-display text-2xl text-alarm-dark">{myRank ? `#${myRank}` : '—'}</div>
            </div>
          </div>

          {/* Security status as a stamp */}
          <div className="flex items-center justify-between pt-3 border-t border-dashed border-paper-line">
            <div>
              <div className="text-[11px] font-bold uppercase">Security status</div>
              <div className="text-[10px] text-ink-muted">Surprise checkpoint sweep</div>
            </div>
            {team.securityScanCleared ? (
              <span className="stamp !rotate-[-6deg] text-[#2F7A45] text-lg">CLEARED</span>
            ) : (
              <span className="stamp !rotate-[-6deg] text-alarm text-lg">PENDING</span>
            )}
          </div>
          {scanRunning && (
            <ScanProgress scanned={scan.scanned} required={scan.required} meScanned={scan.meScanned} tone="paper" />
          )}
        </div>

        {/* 2. Roster */}
        <section className="space-y-2">
          <div className="flex items-center justify-between border-b border-mirage-border pb-2">
            <h2 className="label !text-mirage-text">KNOWN ASSOCIATES</h2>
            <span className="label">{members.length}</span>
          </div>

          <ul>
            {members.map((m, idx) => (
              <li key={idx} className="flex items-center gap-3 py-2.5 border-b border-mirage-surfaceAlt">
                <div className="w-9 h-9 shrink-0 bg-mirage-surfaceAlt flex items-center justify-center font-display text-lg text-mirage-textSecondary">
                  {m.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold break-all">{m.name}</div>
                  <div className="text-[10px] uppercase tracking-[0.15em] text-mirage-textMuted">{m.role}</div>
                </div>
                {scanRunning && m.scanned && (
                  <span className="ml-auto shrink-0 text-[9px] font-bold tracking-[0.15em] px-1.5 py-0.5 bg-mirage-success/20 text-mirage-success">
                    SCANNED
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </PageTransition>
  );
}
