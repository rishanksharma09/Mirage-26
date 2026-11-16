import { useState } from 'react';
import { Timer, Play, Square, RotateCcw, Plus, Minus } from 'lucide-react';
import { GAME_CONSTANTS, GameClock } from '@mirage/shared';
import { startGame, extendGame, endGame, resetGame } from './adminApi';
import { Button, Card, Field, Message, formatCountdown, inputClass, useNow } from './ui';

interface Props {
  clock: GameClock | null;
  /** serverTime - Date.now() when the clock was fetched, to show the server's countdown. */
  serverOffsetMs: number;
  onChanged: () => void;
}

const timeOf = (ts: number | null) => (ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—');

/** Start / extend / end / reset the official game clock. Every phone updates instantly. */
export function GameClockPanel({ clock, serverOffsetMs, onChanged }: Props) {
  const now = useNow() + serverOffsetMs;
  const [duration, setDuration] = useState(String(GAME_CONSTANTS.TOTAL_DURATION_MINUTES));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const status = clock?.status ?? 'not_started';
  const running = status === 'running' && !!clock?.endsAt && clock.endsAt > now;
  const remaining = running && clock?.endsAt ? clock.endsAt - now : 0;

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await action();
      setSuccess(label);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    const mins = Number(duration);
    if (!(mins > 0)) return setError('Enter the game length in minutes.');
    if (!window.confirm(`Start the game now for ${mins} minutes?\n\nEvery phone starts its countdown and clues unlock immediately.`)) return;
    void run(`Game started for ${mins} minutes.`, () => startGame(mins));
  };
  const extend = (mins: number) => {
    if (!window.confirm(`${mins > 0 ? 'Add' : 'Remove'} ${Math.abs(mins)} minutes ${mins > 0 ? 'to' : 'from'} the game?`)) return;
    void run(`${mins > 0 ? 'Added' : 'Removed'} ${Math.abs(mins)} minutes.`, () => extendGame(mins));
  };
  const end = () => {
    if (!window.confirm('End the game NOW?\n\nNo more objects can be collected after this.')) return;
    void run('Game ended.', endGame);
  };
  const reset = () => {
    if (
      !window.confirm(
        'Reset the clock to "not started"?\n\nUse this for testing/rehearsals. Scores, collections and clues are NOT cleared, ' +
          'but clue hints are hidden again until the next start.'
      )
    )
      return;
    void run('Clock reset to "not started".', resetGame);
  };

  return (
    <Card
      title="Game clock"
      icon={<Timer className="w-4 h-4 text-mirage-accent" />}
      right={
        <span
          className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
            running
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : status === 'ended' || status === 'running'
              ? 'bg-red-500/15 border-red-500/40 text-red-300'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
          }`}
        >
          {running ? 'Running' : status === 'not_started' ? 'Not started' : 'Ended'}
        </span>
      }
    >
      <div className="text-center py-1">
        <div className={`text-4xl font-black font-display tracking-wider ${running && remaining <= 5 * 60_000 ? 'text-red-400' : 'text-mirage-text'}`}>
          {running ? formatCountdown(remaining) : status === 'not_started' ? '--:--' : '00:00'}
        </div>
        <div className="text-[11px] text-mirage-textMuted mt-1">
          {running
            ? `Started ${timeOf(clock?.startedAt ?? null)} · ends ${timeOf(clock?.endsAt ?? null)}`
            : status === 'not_started'
            ? 'Players are waiting. Clues are hidden and nothing can be collected.'
            : `Ended ${timeOf(clock?.endsAt ?? null)}. Collections are closed.`}
        </div>
      </div>

      {running ? (
        <div className="space-y-2">
          <div className="grid grid-cols-4 gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => extend(-5)} className="flex items-center justify-center gap-1">
              <Minus className="w-3 h-3" />5
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => extend(5)} className="flex items-center justify-center gap-1">
              <Plus className="w-3 h-3" />5
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => extend(10)} className="flex items-center justify-center gap-1">
              <Plus className="w-3 h-3" />10
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => extend(30)} className="flex items-center justify-center gap-1">
              <Plus className="w-3 h-3" />30
            </Button>
          </div>
          <Button variant="danger" disabled={busy} onClick={end} className="w-full flex items-center justify-center gap-1.5">
            <Square className="w-3.5 h-3.5" /> End game now
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Field label="Game length (minutes)">
            <input className={inputClass} value={duration} onChange={(e) => setDuration(e.target.value)} inputMode="numeric" />
          </Field>
          <Button disabled={busy} onClick={start} className="w-full flex items-center justify-center gap-1.5">
            <Play className="w-3.5 h-3.5" /> {status === 'ended' ? 'Start a new game' : 'Start game'}
          </Button>
          {status === 'ended' && (
            <Button variant="ghost" disabled={busy} onClick={reset} className="w-full flex items-center justify-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" /> Reset to "not started"
            </Button>
          )}
        </div>
      )}

      {error && <Message kind="error">{error}</Message>}
      {success && <Message kind="success">{success}</Message>}
    </Card>
  );
}
