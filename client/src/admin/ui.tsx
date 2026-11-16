import { ReactNode, useEffect, useState } from 'react';

/** Re-renders every second; used for countdowns. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function timeAgo(ts: number | null, now: number): string {
  if (!ts) return '—';
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

export function Card({ title, icon, right, children }: { title: string; icon?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="bg-mirage-surface border border-mirage-border rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-black uppercase tracking-wider text-mirage-textSecondary flex items-center gap-2">
          {icon}
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-mirage-textMuted">{label}</span>
      {children}
      {hint && <span className="block text-[10px] text-mirage-textMuted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full px-3 py-2 rounded-lg bg-mirage-bg border border-mirage-border text-sm text-mirage-text focus:outline-none focus:border-mirage-accent';

type Variant = 'primary' | 'danger' | 'warning' | 'ghost';
const variants: Record<Variant, string> = {
  primary: 'bg-mirage-accent hover:bg-blue-600 text-white',
  danger: 'bg-red-500 hover:bg-red-600 text-white',
  warning: 'bg-amber-500 hover:bg-amber-600 text-black',
  ghost: 'bg-mirage-surfaceAlt hover:bg-mirage-surfaceHover border border-mirage-border text-mirage-textSecondary',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`px-3 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
    />
  );
}

export function Message({ kind, children }: { kind: 'error' | 'success'; children: ReactNode }) {
  const style =
    kind === 'error'
      ? 'bg-red-500/15 border-red-500/40 text-red-300'
      : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
  return <div className={`p-2.5 rounded-lg border text-xs ${style}`}>{children}</div>;
}
