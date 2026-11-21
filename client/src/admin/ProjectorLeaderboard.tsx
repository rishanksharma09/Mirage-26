import { useEffect, useRef, useState, useCallback } from 'react';
import type { LeaderboardEntry } from '@mirage/shared';
import { getAdminToken, setAdminToken, fetchAdminLeaderboard, AdminAuthError } from './adminApi';
import { AdminLogin } from './AdminApp';
import { LogOut, ArrowLeft } from 'lucide-react';

const REFRESH_MS = 10_000;

function MugshotLarge({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#5E574A" strokeWidth="1.2">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
    </svg>
  );
}

const MEDAL = ['🥇', '🥈', '🥉'];

export function ProjectorLeaderboard() {
  const [token, setToken] = useState<string | null>(() => {
    // Check URL query param first (?token=...) or sessionStorage
    const urlToken = new URLSearchParams(window.location.search).get('token');
    if (urlToken) {
      setAdminToken(urlToken);
      return urlToken;
    }
    return getAdminToken();
  });

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [totalTeams, setTotalTeams] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const logout = useCallback(() => {
    setAdminToken(null);
    setToken(null);
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await fetchAdminLeaderboard();
      setEntries(data.standings ?? []);
      setTotalTeams(data.totalTeams ?? 0);
      setLastUpdated(new Date());
      setError(null);
    } catch (err) {
      if (err instanceof AdminAuthError) {
        logout();
      } else {
        setError((err as Error).message || 'Could not reach the server.');
      }
    }
  }, [logout]);

  useEffect(() => {
    document.title = 'MIRAGE · Most Wanted (Projector)';
    if (!token) return;

    void load();
    intervalRef.current = setInterval(load, REFRESH_MS);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [token, load]);

  if (!token) {
    return <AdminLogin onLogin={setToken} />;
  }

  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);

  return (
    <div className="min-h-screen bg-mirage-bg text-mirage-text font-sans flex flex-col">
      {/* Subtle top bar for projector admin controls */}
      <div className="bg-mirage-surface/50 border-b border-mirage-border/50 px-6 py-2 flex items-center justify-between text-xs text-mirage-textMuted">
        <a href="/admin" className="hover:text-mirage-accent flex items-center gap-1.5 transition">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Admin Panel
        </a>
        <div className="flex items-center gap-4">
          <span className="text-[11px] uppercase tracking-wider text-mirage-accent font-semibold">
            SECURE PROJECTOR BROADCAST
          </span>
          <button onClick={logout} className="hover:text-red-400 flex items-center gap-1 transition">
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </div>

      {/* Header */}
      <header className="border-b border-dashed border-mirage-border py-6 text-center shrink-0">
        <div className="label text-mirage-textMuted !tracking-[0.3em] text-sm mb-1">MIRAGE: THE HEIST</div>
        <h1 className="font-display text-[72px] leading-none tracking-[0.06em] text-mirage-accent">MOST WANTED</h1>
        <div className="mt-2 flex items-center justify-center gap-6 text-sm text-mirage-textMuted">
          {totalTeams > 0 && <span className="label">{totalTeams} CREWS AT LARGE</span>}
          {lastUpdated && (
            <span className="label">
              UPDATED {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
        </div>
        {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-8 py-8 flex flex-col gap-8">
        {/* Top 3 podium */}
        {top3.length > 0 && (
          <div className="grid grid-cols-3 gap-6 items-end">
            {/* 2nd place (left) */}
            <div className={top3[1] ? '' : 'invisible'}>
              {top3[1] && <PodiumCard entry={top3[1]} place={2} />}
            </div>
            {/* 1st place (centre, tallest) */}
            <PodiumCard entry={top3[0]} place={1} />
            {/* 3rd place (right) */}
            <div className={top3[2] ? '' : 'invisible'}>
              {top3[2] && <PodiumCard entry={top3[2]} place={3} />}
            </div>
          </div>
        )}

        {/* Full list (rank 4+) */}
        {rest.length > 0 && (
          <section className="bg-mirage-surface border border-mirage-border">
            <div className="flex items-center justify-between border-b border-mirage-border px-5 py-3">
              <span className="label !text-mirage-text !tracking-[0.2em] text-sm">ALL CREWS</span>
              <span className="label text-sm">LOOT</span>
            </div>
            <ol>
              {rest.map((entry) => (
                <li
                  key={entry.teamId}
                  className="flex items-center gap-4 px-5 py-3 border-b border-mirage-surfaceAlt last:border-0"
                >
                  <span className="font-display text-3xl w-12 shrink-0 text-mirage-textMuted">
                    {String(entry.rank).padStart(2, '0')}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-lg font-bold uppercase truncate">{entry.teamName}</div>
                    <div className="text-sm text-mirage-textMuted flex items-center gap-3">
                      <span>{entry.objectsCollectedCount} objects</span>
                      {entry.rareObjectsCount > 0 && (
                        <span className="text-loot font-bold">★ {entry.rareObjectsCount} rare</span>
                      )}
                    </div>
                  </div>
                  <span className="font-type text-2xl shrink-0">{entry.score}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {entries.length === 0 && !error && (
          <div className="flex-1 flex items-center justify-center">
            <p className="font-display text-3xl text-mirage-textMuted tracking-widest uppercase">
              Waiting for scores…
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

function PodiumCard({ entry, place }: { entry: LeaderboardEntry; place: 1 | 2 | 3 }) {
  const first = place === 1;
  return (
    <div
      className={`paper relative p-4 flex flex-col items-center text-center gap-1 ${
        first ? 'border-[3px] border-loot' : place === 2 ? '-rotate-2' : 'rotate-2'
      }`}
    >
      <div
        className={`w-full bg-paper-dim flex items-center justify-center ${
          first ? 'h-36' : 'h-24'
        }`}
      >
        <MugshotLarge size={first ? 72 : 52} />
      </div>
      <span className={`font-display leading-tight ${first ? 'text-5xl text-loot-dark' : 'text-4xl'}`}>
        {MEDAL[place - 1]}
      </span>
      <span className={`font-display leading-tight ${first ? 'text-4xl' : 'text-3xl'}`}>
        #{place}
      </span>
      <span className="text-base font-bold uppercase break-words w-full leading-tight">{entry.teamName}</span>
      <span className="font-type text-2xl">{entry.score}</span>
      <span className="text-sm text-ink-muted">{entry.objectsCollectedCount} objects</span>
      {first && (
        <span className="stamp absolute top-16 -left-1 -right-1 text-center !px-1 text-alarm text-xl bg-paper/80 !border-2">
          PRIME SUSPECT
        </span>
      )}
    </div>
  );
}
