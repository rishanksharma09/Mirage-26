import React, { useState } from 'react';
import {
  Home,
  FileText,
  Package,
  Trophy,
  Users,
  Radio,
  Sparkles,
  ChevronRight,
  Shield,
  Zap,
} from 'lucide-react';
import { GameProvider, useGame } from './context/GameContext';
import { HomePage } from './pages/HomePage';
import { CluesPage } from './pages/CluesPage';
import { InventoryPage } from './pages/InventoryPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { TeamPage } from './pages/TeamPage';
import { ARDiscovery } from './components/ARDiscovery';
import { NotificationPanel } from './components/NotificationPanel';

type Tab = 'home' | 'clues' | 'inventory' | 'leaderboard' | 'team';

function MainAppShell() {
  const { team, login } = useGame();
  const [activeTab, setActiveTab] = useState<Tab>('home');

  // Login form state
  const [pinInput, setPinInput] = useState('');
  const [customNameInput, setCustomNameInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  // --- 1. LOGIN VIEW IF NOT AUTHENTICATED ---
  if (!team) {
    const handleLoginSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!pinInput.trim()) return;

      const success = login(pinInput, customNameInput || undefined);
      if (!success) {
        setLoginError('Invalid access PIN. Try ALPHA1, BRAVO2, CHARLIE3, or DELTA4.');
      }
    };

    const handleQuickPin = (pin: string) => {
      login(pin);
    };

    return (
      <div className="min-h-screen bg-mirage-bg text-mirage-text flex flex-col justify-center items-center p-5 font-mono select-none">
        <div className="w-full max-w-sm bg-mirage-surface p-7 rounded-3xl border border-mirage-border shadow-2xl relative overflow-hidden space-y-6">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-mirage-accent via-cyan-400 to-purple-500" />

          <div className="text-center space-y-1">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-mirage-accent/15 border border-mirage-accent/40 flex items-center justify-center font-display font-black text-xl text-mirage-accent mb-2 shadow-glow">
              M
            </div>
            <h1 className="text-2xl font-display font-black tracking-widest text-gradient">
              MIRAGE
            </h1>
            <p className="text-[11px] text-mirage-textMuted tracking-widest uppercase">
              CAMPUS AR HEIST • OPERATIVE HUD
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-3.5">
            <div>
              <label className="block text-[10px] font-semibold text-mirage-textMuted uppercase mb-1">
                Enter Team Access PIN:
              </label>
              <input
                type="text"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="E.G. ALPHA1"
                required
                className="w-full px-4 py-3 rounded-xl bg-mirage-bgAlt border border-mirage-border text-mirage-text font-bold uppercase tracking-wider text-xs focus:outline-none focus:border-mirage-accent"
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-mirage-textMuted uppercase mb-1">
                Custom Cell Name (Optional):
              </label>
              <input
                type="text"
                value={customNameInput}
                onChange={(e) => setCustomNameInput(e.target.value)}
                placeholder="E.G. GHOST SYNDICATE"
                className="w-full px-4 py-3 rounded-xl bg-mirage-bgAlt border border-mirage-border text-mirage-text text-xs focus:outline-none focus:border-mirage-accent"
              />
            </div>

            {loginError && (
              <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-400 text-[11px]">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl font-bold font-display text-xs uppercase tracking-wider bg-mirage-accent hover:bg-blue-600 text-white shadow-glow transition active:scale-[0.98]"
            >
              INITIALIZE OPERATIVE TERMINAL
            </button>
          </form>

          {/* Quick Demo Pins */}
          <div className="space-y-1.5 pt-3 border-t border-mirage-border/60">
            <span className="block text-[10px] text-mirage-textMuted text-center uppercase">
              Quick Connect Demo Teams:
            </span>
            <div className="grid grid-cols-2 gap-2">
              {[
                { code: 'ALPHA1', name: 'Ghost' },
                { code: 'BRAVO2', name: 'Cyber' },
                { code: 'CHARLIE3', name: 'Shadow' },
                { code: 'DELTA4', name: 'Neon' },
              ].map((p) => (
                <button
                  key={p.code}
                  type="button"
                  onClick={() => handleQuickPin(p.code)}
                  className="py-1.5 px-2.5 rounded-lg bg-mirage-surfaceAlt hover:bg-mirage-surfaceHover border border-mirage-border text-[10px] font-bold text-slate-300 flex items-center justify-between"
                >
                  <span>{p.code}</span>
                  <span className="text-[9px] text-mirage-textMuted font-normal">{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- 2. MAIN FIVE-TAB APP EXPERIENCE ---
  return (
    <div className="min-h-screen bg-mirage-bg text-mirage-text flex flex-col justify-between max-w-md mx-auto relative select-none font-sans">
      {/* Main Page Body (Scrollable, padded for bottom bar) */}
      <main className="flex-1 overflow-y-auto px-4 pt-3 pb-24">
        {activeTab === 'home' && <HomePage />}
        {activeTab === 'clues' && <CluesPage />}
        {activeTab === 'inventory' && <InventoryPage />}
        {activeTab === 'leaderboard' && <LeaderboardPage />}
        {activeTab === 'team' && <TeamPage />}
      </main>

      {/* Fullscreen AR Discovery Experience (Triggered ONLY by FIND IN AR) */}
      <ARDiscovery />

      {/* Slide-over Notifications & Mid-Game Security Scan Panel */}
      <NotificationPanel />

      {/* EXACTLY FIVE MAIN NAVIGATION TABS (Mobile Bottom Bar) */}
      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-40 glass-strong border-t border-mirage-border px-3 py-2 flex items-center justify-around pb-safe">
        {/* Tab 1: Home */}
        <button
          onClick={() => setActiveTab('home')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-xl transition ${
            activeTab === 'home'
              ? 'text-mirage-accent'
              : 'text-mirage-textMuted hover:text-mirage-text'
          }`}
        >
          <Home className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-semibold tracking-wider uppercase">
            Home
          </span>
        </button>

        {/* Tab 2: Clues */}
        <button
          onClick={() => setActiveTab('clues')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-xl transition ${
            activeTab === 'clues'
              ? 'text-mirage-accent'
              : 'text-mirage-textMuted hover:text-mirage-text'
          }`}
        >
          <FileText className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-semibold tracking-wider uppercase">
            Clues
          </span>
        </button>

        {/* Tab 3: Inventory */}
        <button
          onClick={() => setActiveTab('inventory')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-xl transition ${
            activeTab === 'inventory'
              ? 'text-mirage-accent'
              : 'text-mirage-textMuted hover:text-mirage-text'
          }`}
        >
          <Package className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-semibold tracking-wider uppercase">
            Inventory
          </span>
        </button>

        {/* Tab 4: Leaderboard */}
        <button
          onClick={() => setActiveTab('leaderboard')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-xl transition ${
            activeTab === 'leaderboard'
              ? 'text-mirage-accent'
              : 'text-mirage-textMuted hover:text-mirage-text'
          }`}
        >
          <Trophy className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-semibold tracking-wider uppercase">
            Leaderboard
          </span>
        </button>

        {/* Tab 5: Team */}
        <button
          onClick={() => setActiveTab('team')}
          className={`flex flex-col items-center py-1 px-2.5 rounded-xl transition ${
            activeTab === 'team'
              ? 'text-mirage-accent'
              : 'text-mirage-textMuted hover:text-mirage-text'
          }`}
        >
          <Users className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-semibold tracking-wider uppercase">
            Team
          </span>
        </button>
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
