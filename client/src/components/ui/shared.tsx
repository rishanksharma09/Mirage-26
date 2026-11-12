import React from 'react';
import { motion } from 'framer-motion';

// ── RarityBadge ──────────────────────────────────────────────────────
interface RarityBadgeProps {
  rarity: 'common' | 'uncommon' | 'rare';
  size?: 'sm' | 'md';
  showPoints?: number;
}

export function RarityBadge({ rarity, size = 'sm', showPoints }: RarityBadgeProps) {
  const styles = {
    common: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
    uncommon: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    rare: 'bg-purple-500/10 text-amber-400 border-purple-500/25',
  };

  const sizeStyles = size === 'sm' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2.5 py-1';

  return (
    <span className={`inline-flex items-center gap-1 rounded-md border font-semibold uppercase tracking-wider ${styles[rarity]} ${sizeStyles}`}>
      {rarity}
      {showPoints !== undefined && <span className="opacity-70">· {showPoints}pts</span>}
    </span>
  );
}

// ── StatCard ─────────────────────────────────────────────────────────
interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
  accent?: boolean;
}

export function StatCard({ label, value, sublabel, icon, accent }: StatCardProps) {
  return (
    <div className="bg-mirage-surface rounded-xl p-3.5 border border-mirage-border">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] font-medium text-mirage-textMuted uppercase tracking-wider">{label}</span>
        {icon && <span className="text-mirage-textMuted">{icon}</span>}
      </div>
      <div className={`text-xl font-bold font-display ${accent ? 'text-mirage-accent' : 'text-mirage-text'}`}>
        {value}
      </div>
      {sublabel && <div className="text-[10px] text-mirage-textMuted mt-0.5">{sublabel}</div>}
    </div>
  );
}

// ── EmptyState ───────────────────────────────────────────────────────
interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
}

export function EmptyState({ icon, title, description }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="w-14 h-14 rounded-2xl bg-mirage-surface border border-mirage-border flex items-center justify-center text-mirage-textMuted mb-4">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-mirage-text mb-1">{title}</h3>
      <p className="text-xs text-mirage-textMuted max-w-[240px]">{description}</p>
    </div>
  );
}

// ── PageTransition ───────────────────────────────────────────────────
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

// ── NotificationToast ────────────────────────────────────────────────
interface ToastProps {
  type: 'success' | 'warning' | 'info' | 'powerup' | 'security';
  title: string;
  message: string;
  onDismiss?: () => void;
}

export function NotificationToast({ type, title, message, onDismiss }: ToastProps) {
  const colors = {
    success: 'border-emerald-500/30 bg-emerald-500/8',
    warning: 'border-amber-500/30 bg-amber-500/8',
    info: 'border-blue-500/30 bg-blue-500/8',
    powerup: 'border-amber-500/30 bg-amber-500/8',
    security: 'border-red-500/30 bg-red-500/8',
  };

  const titleColors = {
    success: 'text-emerald-400',
    warning: 'text-amber-400',
    info: 'text-blue-400',
    powerup: 'text-amber-400',
    security: 'text-red-400',
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -20, scale: 0.95 }}
      className={`glass-strong rounded-xl p-3.5 border ${colors[type]} mx-4 shadow-lg cursor-pointer`}
      onClick={onDismiss}
    >
      <div className={`text-xs font-bold ${titleColors[type]} mb-0.5`}>{title}</div>
      <div className="text-[11px] text-mirage-textSecondary">{message}</div>
    </motion.div>
  );
}

// ── CountdownTimer ───────────────────────────────────────────────────
export function formatTime(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

