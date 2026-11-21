import { FormEvent, useCallback, useEffect, useState } from 'react';
import { X, Plus, Minus, Trash2 } from 'lucide-react';
import type { TeamState } from '@mirage/shared';
import { adjustScore, deleteGameTeam, fetchTeamDetail, ScoreAdjustment } from './adminApi';
import { Button, Field, Message, inputClass } from './ui';

interface Props {
  teamId: string;
  onClose: () => void;
  onChanged: () => void;
}

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Full view of one team: members, objects, clues, score history, and manual score changes. */
export function TeamDetail({ teamId, onClose, onChanged }: Props) {
  const [state, setState] = useState<TeamState | null>(null);
  const [history, setHistory] = useState<ScoreAdjustment[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const detail = await fetchTeamDetail(teamId);
      setState(detail.state);
      setHistory(detail.scoreAdjustments);
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, [teamId]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const amount = Number(delta);
    if (!Number.isInteger(amount) || amount === 0) return setError('Enter a whole number, e.g. 100 or -50.');
    if (!reason.trim()) return setError('A reason is required (it is kept in the audit history).');
    if (!state) return;
    const verb = amount > 0 ? `Add ${amount}` : `Subtract ${-amount}`;
    if (!window.confirm(`${verb} points ${amount > 0 ? 'to' : 'from'} "${state.team.name}"?\n\nReason: ${reason.trim()}`)) return;

    setBusy(true);
    try {
      await adjustScore(teamId, amount, reason.trim());
      setSuccess(`Score ${amount > 0 ? '+' : ''}${amount} applied.`);
      setDelta('');
      setReason('');
      await load();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const active = state?.team.clues.filter((c) => c.status === 'active') ?? [];
  const hintFor = (id: string) => state?.clueHints.find((h) => h.targetId === id);

  const handleDelete = async () => {
    const name = state?.team.name ?? teamId;
    if (
      !window.confirm(
        `Permanently delete "${name}" from the leaderboard and game?\n\nThis cannot be undone. All their collected objects, clues and score will be erased.`
      )
    )
      return;
    setDeleting(true);
    setError(null);
    try {
      await deleteGameTeam(teamId);
      onChanged();
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70" onClick={onClose}>
      <aside
        className="w-full max-w-lg h-full overflow-y-auto bg-mirage-surface border-l border-mirage-border p-5 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-mirage-text">{state?.team.name ?? 'Loading…'}</h2>
            {state && (
              <p className="text-[11px] text-mirage-textMuted font-mono">
                {state.team.code} · {teamId}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {state && (
              <Button
                type="button"
                variant="danger"
                onClick={handleDelete}
                disabled={deleting}
                className="!py-1 !px-2.5 text-xs flex items-center gap-1.5"
                aria-label="Delete team from leaderboard"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Deleting…' : 'Delete team'}
              </Button>
            )}
            <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg bg-mirage-surfaceAlt border border-mirage-border text-mirage-textMuted hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loadError && <Message kind="error">{loadError}</Message>}

        {state && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat label="Score" value={state.team.score} />
              <Stat label="Objects" value={`${state.collections.length}/${state.totalTargets}`} />
              <Stat label="Active clues" value={active.length} />
            </div>

            {/* Manual score change */}
            <section className="space-y-2">
              <h3 className="text-[10px] font-black uppercase tracking-wider text-mirage-textMuted">Adjust score</h3>
              <form onSubmit={submit} className="space-y-2">
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" onClick={() => setDelta((d) => String((Number(d) || 0) - 50))} aria-label="Minus 50">
                    <Minus className="w-3.5 h-3.5" />
                  </Button>
                  <input className={`${inputClass} text-center`} value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="e.g. 100 or -50" inputMode="numeric" />
                  <Button type="button" variant="ghost" onClick={() => setDelta((d) => String((Number(d) || 0) + 50))} aria-label="Plus 50">
                    <Plus className="w-3.5 h-3.5" />
                  </Button>
                </div>
                <Field label="Reason (kept in history)">
                  <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Bonus for best costume" maxLength={500} />
                </Field>
                {error && <Message kind="error">{error}</Message>}
                {success && <Message kind="success">{success}</Message>}
                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? 'Applying…' : 'Apply score change'}
                </Button>
              </form>
            </section>

            <Section title={`Members (${state.members.length})`}>
              {state.members.length === 0 ? (
                <Empty>No registered members (dev/test team).</Empty>
              ) : (
                state.members.map((m) => (
                  <Row key={m.email}>
                    <span className="break-all">{m.email}</span>
                    {m.isLeader && <span className="text-[10px] text-mirage-accent font-bold">LEADER</span>}
                  </Row>
                ))
              )}
            </Section>

            <Section title={`Active clues (${active.length})`}>
              {active.length === 0 ? (
                <Empty>No active clues.</Empty>
              ) : (
                active.map((c) => (
                  <Row key={c.targetId}>
                    <span className="italic">"{hintFor(c.targetId)?.hint || '—'}"</span>
                    <span className="text-mirage-textMuted shrink-0">{hintFor(c.targetId)?.modelName}</span>
                  </Row>
                ))
              )}
            </Section>

            <Section title={`Collected objects (${state.collections.length})`}>
              {state.collections.length === 0 ? (
                <Empty>Nothing collected yet.</Empty>
              ) : (
                [...state.collections].reverse().map((c) => (
                  <Row key={c.targetId}>
                    <span>
                      <strong>{c.target.model?.name}</strong> <span className="text-mirage-textMuted">· {c.target.location}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="text-emerald-400 font-bold">+{c.points}</span>{' '}
                      <span className="text-mirage-textMuted">{time(c.collectedAt)}</span>
                    </span>
                  </Row>
                ))
              )}
            </Section>

            <Section title={`Score changes (${history.length})`}>
              {history.length === 0 ? (
                <Empty>No manual changes or penalties.</Empty>
              ) : (
                history.map((h) => (
                  <Row key={h.id}>
                    <span>{h.reason}</span>
                    <span className="shrink-0 text-right">
                      <span className={h.delta > 0 ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                        {h.delta > 0 ? '+' : ''}
                        {h.delta}
                      </span>{' '}
                      <span className="text-mirage-textMuted">→ {h.scoreAfter} · {time(h.adjustedAt)}</span>
                    </span>
                  </Row>
                ))
              )}
            </Section>
          </>
        )}
      </aside>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="p-2.5 rounded-lg bg-mirage-bg border border-mirage-border">
      <div className="text-lg font-black text-mirage-text">{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-mirage-textMuted">{label}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-[10px] font-black uppercase tracking-wider text-mirage-textMuted">{title}</h3>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 p-2 rounded-lg bg-mirage-bg border border-mirage-border text-xs text-mirage-text">
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-mirage-textMuted">{children}</p>;
}
