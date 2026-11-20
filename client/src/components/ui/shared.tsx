import React from 'react';
import { motion } from 'framer-motion';

// ── RarityBadge ──────────────────────────────────────────────────────
// A black evidence tag; reads on both the dark desk and paper cards.
interface RarityBadgeProps {
  rarity: 'common' | 'uncommon' | 'rare';
  size?: 'sm' | 'md';
  showPoints?: number;
}

export function RarityBadge({ rarity, size = 'sm', showPoints }: RarityBadgeProps) {
  const styles = {
    common: 'text-paper',
    uncommon: 'text-intel',
    rare: 'text-loot',
  };

  const sizeStyles = size === 'sm' ? 'text-[9px] px-1.5 py-0.5' : 'text-[11px] px-2 py-1';

  return (
    <span
      className={`inline-flex items-center gap-1 bg-ink font-bold uppercase tracking-[0.18em] whitespace-nowrap ${styles[rarity]} ${sizeStyles}`}
    >
      {rarity}
      {showPoints !== undefined && <span className="opacity-80">· {showPoints}</span>}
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
    <div className="border border-mirage-border p-3">
      <div className="flex items-center justify-between mb-1">
        <span className="label">{label}</span>
        {icon && <span className="text-mirage-textMuted">{icon}</span>}
      </div>
      <div className={`text-2xl font-display leading-none ${accent ? 'text-mirage-accent' : 'text-mirage-text'}`}>{value}</div>
      {sublabel && <div className="text-[10px] text-mirage-textMuted mt-1">{sublabel}</div>}
    </div>
  );
}

// ── PageHeader ───────────────────────────────────────────────────────
// Optional "CASE 26 · FILE 02" kicker, big block title, optional right-hand note.
interface PageHeaderProps {
  file?: string;
  title: string;
  right?: React.ReactNode;
}

export function PageHeader({ file, title, right }: PageHeaderProps) {
  return (
    <header className="flex items-end justify-between gap-3 pt-2 pb-3 border-b border-dashed border-mirage-border">
      <div className="min-w-0">
        {file && <div className="label">CASE 26 · {file}</div>}
        <h1 className="font-display text-[34px] leading-[1.05] tracking-wide text-mirage-text uppercase">{title}</h1>
      </div>
      {right && <div className="shrink-0 text-[10px] tracking-[0.15em] uppercase text-mirage-textMuted text-right">{right}</div>}
    </header>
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
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center border border-dashed border-mirage-borderLight">
      <div className="text-mirage-textMuted mb-3">{icon}</div>
      <h3 className="font-display text-xl tracking-wide uppercase text-mirage-text mb-1">{title}</h3>
      <p className="font-type text-[13px] text-mirage-textMuted max-w-[260px] leading-snug">{description}</p>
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

/** Game length as an adjective: "3-hour", "2.5-hour" or "45-minute". */
export function formatDurationAdjective(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes >= 60 && minutes % 30 === 0) return `${minutes / 60}-hour`;
  return `${minutes}-minute`;
}

export function formatTime(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}
