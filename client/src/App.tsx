import { useEffect, useState } from 'react';
import { GameProvider, useGame } from './context/GameContext';
import { HomePage } from './pages/HomePage';
import { CluesPage } from './pages/CluesPage';
import { InventoryPage } from './pages/InventoryPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { TeamPage } from './pages/TeamPage';
import { HowToPlayPage } from './pages/HowToPlayPage';
import { ARDiscovery } from './components/ARDiscovery';
import { NotificationPanel } from './components/NotificationPanel';
import { PermissionGate } from './components/PermissionGate';
import { PullToRefresh } from './components/PullToRefresh';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { fetchAuthConfig, AuthConfig } from './services/api';
import { REGISTER_URL } from './config';
import { Camera, CalendarClock, ExternalLink } from 'lucide-react';

type Tab = 'home' | 'clues' | 'inventory' | 'leaderboard' | 'team' | 'howto';

const TABS: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Brief' },
  { id: 'clues', label: 'Clues' },
  { id: 'inventory', label: 'Vault' },
  { id: 'leaderboard', label: 'Wanted' },
  { id: 'team', label: 'Crew' },
  { id: 'howto', label: 'How to Play' },
];

function LoginScreen() {
  const { signInWithGoogle, signInDev, openPracticeCamera } = useGame();

  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [configError, setConfigError] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Testing-only PIN form state
  const [pinInput, setPinInput] = useState('');
  const [customNameInput, setCustomNameInput] = useState('');

  useEffect(() => {
    fetchAuthConfig()
      .then(setConfig)
      .catch(() => setConfigError(true));
  }, []);

  const handleGoogleCredential = async (credential: string) => {
    setSigningIn(true);
    setLoginError(null);
    const error = await signInWithGoogle(credential);
    if (error) {
      setLoginError(error);
      setSigningIn(false);
    }
  };

  // Test teams by PIN, only when the server enables it (ALLOW_DEV_LOGIN=true)
  const pinMode = !!config?.devLogin;

  const handlePin = async (pin: string, name?: string) => {
    if (!pin.trim()) return;
    setLoginError(null);
    const error = await signInDev(pin, name);
    if (error) setLoginError(error);
  };

  return (
    <div className="min-h-screen bg-mirage-bg text-mirage-text flex flex-col justify-center items-center px-4 py-8 select-none">
      {/* Practice camera (Test the game): works without signing in */}
      <ARDiscovery />
      <div className="w-full max-w-sm space-y-6">
        {/* Wordmark */}
        <div className="text-center">
          <div className="font-display text-[64px] leading-none tracking-[0.06em]">MIRAGE</div>
          <div className="label mt-1">THE HEIST · CASE 26</div>
        </div>

        {/* 1. Game day notice + registration */}
        {/* <div className="paper relative p-5 pt-6 space-y-4 -rotate-1">
          <span className="tape" aria-hidden="true" />
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-alarm" />
            <span className="label">GAME DAY ACCESS</span>
          </div>
          <h1 className="font-display text-3xl leading-none uppercase">Login opens on game day</h1>
          <p className="font-type text-[13px] leading-snug text-ink-muted">
            You will be able to log in on the day of the game, with the Google account you registered with. Your
            crew is found automatically.
          </p>
          <p className="font-type text-[13px] leading-snug text-ink-muted">Not registered yet? Register your crew on the MIRAGE website.</p>
          {REGISTER_URL && (
            <a href={REGISTER_URL} target="_blank" rel="noopener noreferrer" className="btn btn-ink w-full">
              <span>REGISTER</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div> */}

        {/* 2. Try the AR camera without an account */}
        <div className="bg-mirage-surface border border-mirage-border p-5 space-y-3">
          <span className="label !text-mirage-accent font-bold">TEST THE GAME</span>
          <p className="text-[12px] leading-relaxed text-mirage-textSecondary">
            See how it works right now. A GTA VI disc hides around you: open the camera, look around slowly until it
            appears, tap it and answer its question. No login needed.
          </p>
          <button onClick={openPracticeCamera} className="btn btn-alarm w-full">
            <Camera className="w-4 h-4" />
            <span>TEST THE GAME</span>
          </button>
        </div>

        {/* 3. Sign-in (always available, so organisers can test any time) */}
        <div className="bg-mirage-surface border border-mirage-border p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="label">CREW CHECK-IN</span>
            <span className="text-[10px] font-bold tracking-[0.2em] text-alarm">GAME DAY</span>
          </div>

          <div className="bg-ink p-2">
            {config?.googleClientId ? (
              <GoogleSignInButton
                clientId={config.googleClientId}
                onCredential={handleGoogleCredential}
                disabled={signingIn}
              />
            ) : configError ? (
              <div className="text-[11px] text-mirage-accent text-center py-2">
                Cannot reach the game server. Check your connection and reload.
              </div>
            ) : config ? (
              <div className="text-[11px] text-hot text-center py-2">
                Google sign-in is not configured on the server.
              </div>
            ) : (
              <div className="text-[11px] text-mirage-textMuted text-center py-2 animate-pulse">Connecting…</div>
            )}
          </div>

          {signingIn && (
            <div className="text-[11px] font-bold tracking-[0.2em] uppercase text-mirage-text text-center animate-pulse">
              Locating your crew…
            </div>
          )}

          {loginError && (
            <div className="p-2.5 border-2 border-alarm text-alarm text-[11px] font-bold">
              {loginError}
            </div>
          )}
        </div>

        {/* Testing-only PIN login */}
        {pinMode && (
          <div className="space-y-3 pt-4 border-t border-dashed border-mirage-border">
            <span className="block label text-center">Dev login (server test teams)</span>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePin(pinInput, customNameInput || undefined);
              }}
              className="space-y-2"
            >
              <input
                type="text"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="TEAM PIN, E.G. ALPHA1"
                aria-label="Team PIN"
                className="w-full px-4 py-3 bg-mirage-bgAlt border border-mirage-border text-mirage-text font-bold uppercase tracking-[0.2em] text-xs focus:outline-none focus:border-paper"
              />
              <input
                type="text"
                value={customNameInput}
                onChange={(e) => setCustomNameInput(e.target.value)}
                placeholder="Team name (optional)"
                aria-label="Team name"
                className="w-full px-4 py-3 bg-mirage-bgAlt border border-mirage-border text-mirage-text text-xs focus:outline-none focus:border-paper"
              />
              <button type="submit" className="btn btn-ghost w-full">
                Enter with PIN
              </button>
            </form>
            <div className="grid grid-cols-2 gap-2">
              {['ALPHA1', 'BRAVO2', 'CHARLIE3', 'DELTA4'].map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handlePin(code)}
                  className="py-2.5 px-2.5 border border-mirage-border hover:border-paper text-[10px] font-bold tracking-[0.2em] text-mirage-textSecondary"
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MainAppShell() {
  const { team, restoringSession } = useGame();
  const [activeTab, setActiveTab] = useState<Tab>('home');

  // --- 1. LOGIN VIEW IF NOT AUTHENTICATED ---
  if (!team) {
    if (restoringSession) {
      return (
        <div className="min-h-screen bg-mirage-bg text-mirage-textMuted flex items-center justify-center text-[11px] tracking-[0.3em] uppercase animate-pulse">
          Re-establishing secure line…
        </div>
      );
    }
    return <LoginScreen />;
  }

  // --- 2. MAIN FIVE-TAB APP EXPERIENCE ---
  return (
    // Fixed to the visible screen height: only <main> scrolls, so the page itself never bounces
    // on a pull-down (which used to push the header off-screen and lift the bottom bar).
    <div className="fixed inset-0 h-[100dvh] bg-mirage-bg text-mirage-text flex flex-col max-w-md mx-auto select-none">
      <PullToRefresh className="px-4 pt-3 pb-6">
        {activeTab === 'home' && <HomePage />}
        {activeTab === 'clues' && <CluesPage />}
        {activeTab === 'inventory' && <InventoryPage />}
        {activeTab === 'leaderboard' && <LeaderboardPage />}
        {activeTab === 'team' && <TeamPage />}
        {activeTab === 'howto' && <HowToPlayPage />}
      </PullToRefresh>

      {/* Fullscreen AR Discovery Experience (Triggered ONLY by FIND IN AR) */}
      <ARDiscovery />

      {/* Slide-over Notifications & Mid-Game Security Scan Panel */}
      <NotificationPanel />

      {/* Blocks the game while location or camera access is denied */}
      <PermissionGate />

      {/* Five main tabs (bottom bar) */}
      <nav
        aria-label="Main"
        className="shrink-0 z-40 bg-ink-deep border-t border-mirage-border grid grid-cols-6 pb-safe"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[60px] px-0.5 flex items-center justify-center text-center leading-tight border-t-[3px] text-[10px] font-bold tracking-[0.08em] uppercase transition-colors ${
                active ? 'border-alarm text-mirage-text' : 'border-transparent text-mirage-textMuted hover:text-mirage-text'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export function App() {
  return (
    <GameProvider>
      <MainAppShell />
    </GameProvider>
  );
}
