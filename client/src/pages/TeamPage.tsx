import React from 'react';
import {
  Users,
  Shield,
  Trophy,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Info,
  Award,
  Zap,
} from 'lucide-react';
import { useGame } from '../context/GameContext';
import { MOCK_TEAM_MEMBERS } from '../mockData';
import { StatCard, PageTransition } from '../components/ui/shared';

export function TeamPage() {
  const { team, logout, leaderboard, securityScan } = useGame();

  if (!team) return null;

  const myRank = leaderboard.findIndex((t) => t.teamId === team.id) + 1 || 1;
  const members = MOCK_TEAM_MEMBERS[team.id] || [
    { name: 'Operative Alpha', role: 'Team Lead' },
    { name: 'Operative Beta', role: 'Field Navigator' },
    { name: 'Operative Gamma', role: 'Cipher Specialist' },
  ];

  return (
    <PageTransition>
      <div className="space-y-4 pb-6">
        {/* Header */}
        <div className="flex items-center justify-between pt-1 pb-1">
          <div className="flex items-center space-x-2">
            <Users className="w-5 h-5 text-mirage-accent" />
            <h1 className="text-lg font-display font-bold text-mirage-text">
              Team Dossier
            </h1>
          </div>
          <button
            onClick={logout}
            className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 text-xs font-semibold transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>DISCONNECT</span>
          </button>
        </div>

        {/* 1. Team Profile Card */}
        <div className="bg-mirage-surface rounded-2xl p-5 border border-mirage-border shadow-card relative overflow-hidden space-y-4">
          <div className="flex items-center space-x-4">
            <div className="w-14 h-14 rounded-2xl bg-mirage-accent/10 border-2 border-mirage-accent flex items-center justify-center font-display font-black text-2xl text-mirage-accent shadow-glow">
              {team.name.charAt(0)}
            </div>
            <div>
              <h2 className="text-lg font-display font-black text-mirage-text">
                {team.name}
              </h2>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-mirage-textMuted">
                <span>Access PIN: <strong className="text-mirage-accent font-mono">{team.code}</strong></span>
                <span>•</span>
                <span>ID: {team.id}</span>
              </div>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-mirage-border/60 text-center">
            <div className="p-2 rounded-xl bg-mirage-bgAlt border border-mirage-border">
              <div className="text-[10px] text-mirage-textMuted uppercase font-semibold">SCORE</div>
              <div className="text-base font-black text-mirage-accent font-display mt-0.5">
                {team.score}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-mirage-bgAlt border border-mirage-border">
              <div className="text-[10px] text-mirage-textMuted uppercase font-semibold">COLLECTED</div>
              <div className="text-base font-black text-slate-100 font-display mt-0.5">
                {team.collectedTargetIds?.length || 0}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-mirage-bgAlt border border-mirage-border">
              <div className="text-[10px] text-mirage-textMuted uppercase font-semibold">RANK</div>
              <div className="text-base font-black text-amber-400 font-display mt-0.5">
                #{myRank}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Security Check-in Status */}
        <div className="bg-mirage-surface rounded-xl p-3.5 border border-mirage-border flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Shield className="w-5 h-5 text-mirage-accent" />
            <div>
              <div className="text-xs font-bold text-mirage-text">COS Security Status</div>
              <div className="text-[10px] text-mirage-textMuted">Emergency campus muster protocol</div>
            </div>
          </div>

          {team.securityScanCleared ? (
            <span className="px-2 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> CLEARED
            </span>
          ) : (
            <span className="px-2 py-1 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-400 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> PENDING SCAN
            </span>
          )}
        </div>

        {/* 3. Team Roster */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-mirage-textMuted uppercase tracking-wider px-1">
            Registered Operatives ({members.length})
          </div>

          <div className="space-y-1.5">
            {members.map((m, idx) => (
              <div
                key={idx}
                className="bg-mirage-surface rounded-xl p-3 border border-mirage-border flex items-center justify-between"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-7 h-7 rounded-lg bg-mirage-surfaceAlt border border-mirage-border flex items-center justify-center font-bold text-xs text-mirage-textSecondary">
                    {m.name.charAt(0)}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-mirage-text">{m.name}</div>
                    <div className="text-[10px] text-mirage-textMuted">{m.role}</div>
                  </div>
                </div>

                <span className="text-[10px] text-emerald-400 font-semibold px-2 py-0.5 rounded bg-emerald-500/10">
                  ONLINE
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 4. Official Game Rules Summary */}
        <div className="bg-mirage-surface rounded-2xl p-4 border border-mirage-border space-y-2.5">
          <div className="flex items-center space-x-2 text-xs font-bold text-mirage-accent uppercase tracking-wider">
            <Info className="w-4 h-4" />
            <span>OPERATIONAL DIRECTIVES</span>
          </div>

          <ul className="space-y-2 text-[11px] text-mirage-textSecondary leading-relaxed">
            <li className="flex items-start gap-2">
              <span className="text-mirage-accent font-bold">•</span>
              <span><strong>150-Minute Heist:</strong> Teams race to collect as many campus relics as possible before the countdown expires.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-mirage-accent font-bold">•</span>
              <span><strong>Geofence Requirement:</strong> AR scanning is locked until your team is within 20 meters of the assigned objective.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-mirage-accent font-bold">•</span>
              <span><strong>Cipher Decryption:</strong> Tapping the 3D relic in AR reveals the riddle. Submit the correct answer to bank points and unlock the next location hint.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="text-mirage-accent font-bold">•</span>
              <span><strong>COS Emergency Scan:</strong> If a surprise security alert sounds, report to the Center of Science within 5 minutes or face a 100-point penalty.</span>
            </li>
          </ul>
        </div>
      </div>
    </PageTransition>
  );
}

