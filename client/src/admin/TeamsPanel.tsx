import { useMemo, useState } from 'react';
import { Users, Search, CheckCircle2, AlertTriangle } from 'lucide-react';
import { AdminTeamRow } from './adminApi';
import { Card, inputClass, timeAgo, useNow } from './ui';

interface Props {
  teams: AdminTeamRow[];
  scanActive: boolean;
  onSelect: (teamId: string) => void;
}

/** Every team that has entered the game, highest score first, with search. */
export function TeamsPanel({ teams, scanActive, onSelect }: Props) {
  const now = useNow(10_000);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter((t) => t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q) || t.teamId.toLowerCase().includes(q));
  }, [teams, search]);

  return (
    <Card
      title={`Teams (${teams.length})`}
      icon={<Users className="w-4 h-4 text-mirage-accent" />}
      right={
        <div className="relative w-48">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-mirage-textMuted" />
          <input className={`${inputClass} pl-8 py-1.5 text-xs`} placeholder="Search name or code" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      }
    >
      {teams.length === 0 ? (
        <p className="text-xs text-mirage-textMuted py-6 text-center">No team has signed in yet. Teams appear here after their first sign-in.</p>
      ) : (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-mirage-textMuted border-b border-mirage-border">
                <th className="py-2 px-2">#</th>
                <th className="py-2 px-2">Team</th>
                <th className="py-2 px-2 text-right">Score</th>
                <th className="py-2 px-2 text-right">Objects</th>
                <th className="py-2 px-2 text-right">Clues</th>
                <th className="py-2 px-2 text-right">Members</th>
                {scanActive && <th className="py-2 px-2">Scan</th>}
                <th className="py-2 px-2">Last active</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr
                  key={t.teamId}
                  onClick={() => onSelect(t.teamId)}
                  className="border-b border-mirage-border/50 hover:bg-mirage-surfaceAlt cursor-pointer"
                >
                  <td className="py-2 px-2 text-mirage-textMuted font-mono">{teams.indexOf(t) + 1}</td>
                  <td className="py-2 px-2">
                    <div className="font-bold text-mirage-text">{t.name}</div>
                    <div className="text-[10px] text-mirage-textMuted font-mono">{t.code}</div>
                  </td>
                  <td className="py-2 px-2 text-right font-bold text-mirage-text">{t.score}</td>
                  <td className="py-2 px-2 text-right">{t.objectsCollected}</td>
                  <td className="py-2 px-2 text-right">{t.activeClues}</td>
                  <td className="py-2 px-2 text-right">{t.registeredMembers || '—'}</td>
                  {scanActive && (
                    <td className="py-2 px-2">
                      {t.securityScanCleared ? (
                        <span className="text-emerald-400 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />Cleared {t.securityScanCheckins}/{t.securityScanRequired}</span>
                      ) : (
                        <span className="text-amber-400 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />Pending {t.securityScanCheckins}/{t.securityScanRequired}</span>
                      )}
                    </td>
                  )}
                  <td className="py-2 px-2 text-mirage-textMuted">{timeAgo(t.lastActiveAt, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <p className="text-xs text-mirage-textMuted py-4 text-center">No team matches "{search}".</p>}
        </div>
      )}
    </Card>
  );
}
