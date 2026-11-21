import { FormEvent, useCallback, useEffect, useState } from 'react';
import { RefreshCw, LogOut, Database, Wifi, Users, ShieldCheck, KeyRound } from 'lucide-react';
import {
  AdminAuthError,
  AdminStatus,
  AdminTeamRow,
  fetchStatus,
  fetchTeams,
  getAdminToken,
  setAdminToken,
  verifyAdminToken,
} from './adminApi';
import { ScanPanel } from './ScanPanel';
import { GameClockPanel } from './GameClockPanel';
import { HotZonePanel } from './HotZonePanel';
import { DangerZonePanel } from './DangerZonePanel';
import { PowerUpPanel } from './PowerUpPanel';
import { TeamsPanel } from './TeamsPanel';
import { RegistrationsPanel } from './RegistrationsPanel';
import { TeamDetail } from './TeamDetail';
import { LeaderboardVisibilityPanel } from './LeaderboardVisibilityPanel';
import { Button, Message, inputClass } from './ui';

const STATUS_POLL_MS = 5_000;
const TEAMS_POLL_MS = 10_000;

/**
 * Organiser panel at /admin. Uses the server's ADMIN_TOKEN (not a player login).
 * Refreshes status every 5 s and the team list every 10 s.
 */
export function AdminApp() {
  const [token, setToken] = useState<string | null>(() => getAdminToken());

  const logout = useCallback(() => {
    setAdminToken(null);
    setToken(null);
  }, []);

  useEffect(() => {
    document.title = 'MIRAGE Admin';
  }, []);

  if (!token) return <AdminLogin onLogin={setToken} />;
  return <Dashboard onLogout={logout} />;
}

export function AdminLogin({ onLogin }: { onLogin: (token: string) => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await verifyAdminToken(value.trim());
      setAdminToken(value.trim());
      onLogin(value.trim());
    } catch (err) {
      setError(err instanceof AdminAuthError ? 'Wrong admin token.' : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-mirage-bg text-mirage-text flex items-center justify-center p-5">
      <form onSubmit={submit} className="w-full max-w-sm bg-mirage-surface border border-mirage-border rounded-2xl p-6 space-y-4">
        <div className="text-center space-y-1">
          <KeyRound className="w-8 h-8 mx-auto text-mirage-accent" />
          <h1 className="text-xl font-display font-black tracking-widest">MIRAGE ADMIN</h1>
          <p className="text-[11px] text-mirage-textMuted">Enter the server's ADMIN_TOKEN.</p>
        </div>
        <input
          type="password"
          className={inputClass}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Admin token"
          autoFocus
          autoComplete="off"
        />
        {error && <Message kind="error">{error}</Message>}
        <Button type="submit" disabled={busy || !value.trim()} className="w-full">
          {busy ? 'Checking…' : 'Sign in'}
        </Button>
      </form>
    </div>
  );
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [teams, setTeams] = useState<AdminTeamRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  // serverTime - Date.now(): shows the server's countdown even if this computer's clock is off
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof AdminAuthError) onLogout();
      else setError((err as Error).message || 'Cannot reach the server.');
    },
    [onLogout]
  );

  const loadStatus = useCallback(async () => {
    try {
      const next = await fetchStatus();
      setStatus(next);
      setServerOffsetMs(next.serverTime - Date.now());
      setError(null);
      setLastUpdated(Date.now());
    } catch (err) {
      handleError(err);
    }
  }, [handleError]);

  const loadTeams = useCallback(async () => {
    try {
      setTeams(await fetchTeams());
    } catch (err) {
      handleError(err);
    }
  }, [handleError]);

  const refreshAll = useCallback(() => {
    void loadStatus();
    void loadTeams();
  }, [loadStatus, loadTeams]);

  useEffect(() => {
    refreshAll();
    const s = setInterval(loadStatus, STATUS_POLL_MS);
    const t = setInterval(loadTeams, TEAMS_POLL_MS);
    return () => {
      clearInterval(s);
      clearInterval(t);
    };
  }, [refreshAll, loadStatus, loadTeams]);

  const scan = status?.activeScan ?? null;
  const clearedCount = teams.filter((t) => t.securityScanCleared).length;

  return (
    <div className="min-h-screen bg-mirage-bg text-mirage-text">
      <header className="sticky top-0 z-40 bg-mirage-bg/95 backdrop-blur border-b border-mirage-border">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-display font-black tracking-widest text-gradient">MIRAGE ADMIN</h1>
            <p className="text-[10px] text-mirage-textMuted">
              {lastUpdated ? `Updated ${new Date(lastUpdated).toLocaleTimeString()}` : 'Connecting…'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={refreshAll} className="flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <Button variant="ghost" onClick={onLogout} className="flex items-center gap-1.5">
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-4 space-y-4">
        {error && <Message kind="error">{error}</Message>}

        {/* Status bar */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatusTile
            icon={<Database className="w-4 h-4" />}
            label="Databases"
            value={status ? `${status.databases.postgres ? 'PG ✓' : 'PG ✗'}  ${status.databases.redis ? 'Redis ✓' : 'Redis ✗'}` : '—'}
            bad={!!status && (!status.databases.postgres || !status.databases.redis)}
          />
          <StatusTile icon={<Wifi className="w-4 h-4" />} label="Connected phones" value={status ? String(status.connectedSockets) : '—'} />
          <StatusTile icon={<Users className="w-4 h-4" />} label="Teams in game" value={String(teams.length)} />
          <StatusTile
            icon={<ShieldCheck className="w-4 h-4" />}
            label="Security scan"
            value={scan ? `${clearedCount}/${teams.length} cleared` : 'Not running'}
            bad={!!scan}
          />
        </div>

        <GameClockPanel clock={status?.gameClock ?? null} serverOffsetMs={serverOffsetMs} onChanged={refreshAll} />

        <div className="grid md:grid-cols-2 gap-4 items-start">
          <ScanPanel activeScan={scan} clearedCount={clearedCount} totalTeams={teams.length} onChanged={refreshAll} />
          <PowerUpPanel activePowerUp={status?.activePowerUp ?? null} flags={status?.powerUpFlags ?? ['2X_SCORE']} onChanged={refreshAll} />
          <HotZonePanel activeHotZone={status?.activeHotZone ?? null} serverOffsetMs={serverOffsetMs} onChanged={refreshAll} />
        </div>

        <TeamsPanel teams={teams} scanActive={!!scan} onSelect={setSelectedTeamId} />

        <LeaderboardVisibilityPanel onAuthError={onLogout} />

        <RegistrationsPanel onChanged={loadTeams} onAuthError={onLogout} />

        <DangerZonePanel onChanged={refreshAll} />
      </main>

      {selectedTeamId && (
        <TeamDetail teamId={selectedTeamId} onClose={() => setSelectedTeamId(null)} onChanged={loadTeams} />
      )}
    </div>
  );
}

function StatusTile({ icon, label, value, bad }: { icon: React.ReactNode; label: string; value: string; bad?: boolean }) {
  return (
    <div className={`p-3 rounded-xl border ${bad ? 'bg-amber-500/10 border-amber-500/30' : 'bg-mirage-surface border-mirage-border'}`}>
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mirage-textMuted">
        {icon}
        {label}
      </div>
      <div className="text-sm font-bold text-mirage-text mt-1">{value}</div>
    </div>
  );
}
