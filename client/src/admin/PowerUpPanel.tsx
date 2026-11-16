import { FormEvent, useState } from 'react';
import { Zap } from 'lucide-react';
import { ActivePowerUp, GAME_CONSTANTS } from '@mirage/shared';
import { activatePowerUp } from './adminApi';
import { Button, Card, Field, Message, formatCountdown, inputClass, useNow } from './ui';

const FLAG_LABELS: Record<string, string> = {
  '2X_SCORE': 'Double Loot (2× points)',
};

interface Props {
  activePowerUp: ActivePowerUp | null;
  flags: string[];
  onChanged: () => void;
}

/** Turn on a global power-up for every team, or watch the active one. */
export function PowerUpPanel({ activePowerUp, flags, onChanged }: Props) {
  const now = useNow();
  const [flag, setFlag] = useState(flags[0] ?? '2X_SCORE');
  const [minutes, setMinutes] = useState(String(GAME_CONSTANTS.POWER_UPS.DURATION_MINUTES));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const active = activePowerUp && activePowerUp.expiresAt > now ? activePowerUp : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const mins = Number(minutes);
    if (!(mins > 0)) return setError('Duration must be a positive number of minutes.');
    const label = FLAG_LABELS[flag] ?? flag;
    const replacing = active ? `\n\n"${active.name}" is still active and will be replaced.` : '';
    if (!window.confirm(`Activate ${label} for ${mins} minutes for every team?${replacing}`)) return;

    setBusy(true);
    try {
      await activatePowerUp(flag, mins);
      setSuccess(`${label} is live for ${mins} minutes.`);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Power-ups"
      icon={<Zap className="w-4 h-4 text-amber-400" />}
      right={
        active ? (
          <span className="text-lg font-black font-display text-amber-400">{formatCountdown(active.expiresAt - now)}</span>
        ) : (
          <span className="text-[10px] uppercase tracking-wider text-mirage-textMuted">None active</span>
        )
      }
    >
      {active && (
        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          <strong>{active.name}</strong> is active. {active.description}
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Power-up">
            <select className={inputClass} value={flag} onChange={(e) => setFlag(e.target.value)}>
              {flags.map((f) => (
                <option key={f} value={f}>
                  {FLAG_LABELS[f] ?? f}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Duration (min)">
            <input className={inputClass} value={minutes} onChange={(e) => setMinutes(e.target.value)} inputMode="decimal" />
          </Field>
        </div>

        {error && <Message kind="error">{error}</Message>}
        {success && <Message kind="success">{success}</Message>}

        <Button type="submit" variant="warning" disabled={busy} className="w-full">
          {busy ? 'Activating…' : active ? 'Replace active power-up' : 'Activate for all teams'}
        </Button>
      </form>
    </Card>
  );
}
