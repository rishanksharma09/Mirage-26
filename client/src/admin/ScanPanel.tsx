import { FormEvent, useState } from 'react';
import { ShieldAlert, Crosshair } from 'lucide-react';
import { GAME_CONSTANTS } from '@mirage/shared';
import { AdminScan, startScan } from './adminApi';
import { Button, Card, Field, Message, formatCountdown, inputClass, useNow } from './ui';

interface Props {
  activeScan: AdminScan | null;
  clearedCount: number;
  totalTeams: number;
  onChanged: () => void;
}

/** Start a security scan, or watch the running one (with its answer, for organisers). */
export function ScanPanel({ activeScan, clearedCount, totalTeams, onChanged }: Props) {
  const now = useNow();
  const [form, setForm] = useState({
    locationName: '',
    latitude: '',
    longitude: '',
    radiusMeters: '30',
    timeLimitMinutes: String(GAME_CONSTANTS.SECURITY_SCAN.WINDOW_MINUTES),
    penaltyPoints: String(GAME_CONSTANTS.SECURITY_SCAN.PENALTY_POINTS),
    question: '',
    answer: '',
  });
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  // For an organiser standing at the checkpoint
  const useMyLocation = () => {
    if (!navigator.geolocation) return setError('This browser has no location access.');
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(7),
          longitude: pos.coords.longitude.toFixed(7),
        }));
        setLocating(false);
        if (pos.coords.accuracy > 30) {
          setError(`GPS accuracy is only ±${Math.round(pos.coords.accuracy)}m here. Consider a larger radius.`);
        }
      },
      (err) => {
        setLocating(false);
        setError(`Could not get location: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const input = {
      locationName: form.locationName.trim(),
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      radiusMeters: Number(form.radiusMeters),
      timeLimitMinutes: Number(form.timeLimitMinutes),
      penaltyPoints: Number(form.penaltyPoints),
      question: form.question.trim(),
      answer: form.answer.trim(),
    };
    if (!input.locationName) return setError('Location name is required.');
    if (!!input.question !== !!input.answer) return setError('Give both a question and an answer, or leave both empty.');
    if (!Number.isFinite(input.latitude) || !Number.isFinite(input.longitude) || !form.latitude || !form.longitude) {
      return setError('Latitude and longitude are required.');
    }
    if (!(input.radiusMeters > 0) || !(input.timeLimitMinutes > 0)) return setError('Radius and time limit must be positive.');
    if (form.penaltyPoints.trim() === '' || !Number.isInteger(input.penaltyPoints) || input.penaltyPoints < 0) {
      return setError('Penalty must be a whole number of 0 or more.');
    }

    const ok = window.confirm(
      `Start the security scan now?\n\n` +
        `Location: ${input.locationName} (radius ${input.radiusMeters} m)\n` +
        `Time limit: ${input.timeLimitMinutes} min\n` +
        `Check-in: ${input.question ? 'tap the scanner, then answer the question' : 'tap the scanner (no question)'}\n` +
        `Every team that doesn't clear it loses ${input.penaltyPoints} points.\n\n` +
        `All players are alerted immediately.`
    );
    if (!ok) return;

    setBusy(true);
    try {
      await startScan(input);
      setSuccess('Security scan started. All players have been alerted.');
      setForm((f) => ({ ...f, question: '', answer: '' }));
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (activeScan) {
    const remaining = activeScan.deadline - now;
    return (
      <Card
        title="Security scan running"
        icon={<ShieldAlert className="w-4 h-4 text-red-400" />}
        right={<span className="text-lg font-black font-display text-red-400">{formatCountdown(remaining)}</span>}
      >
        <div className="grid grid-cols-2 gap-2 text-xs">
          <Info label="Location" value={activeScan.designatedLocationName} />
          <Info label="Radius" value={`${activeScan.radiusMeters} m`} />
          <Info label="Cleared" value={`${clearedCount} / ${totalTeams} teams`} />
          <Info label="Penalty" value={`-${activeScan.penaltyPoints} pts`} />
        </div>
        <div className="p-3 rounded-lg bg-mirage-bg border border-mirage-border space-y-1 text-xs">
          {activeScan.question ? (
            <>
              <div className="text-mirage-textMuted">Question: <span className="text-mirage-text">{activeScan.question}</span></div>
              <div className="text-mirage-textMuted">Answer: <span className="text-emerald-300 font-bold">{activeScan.answer}</span></div>
            </>
          ) : (
            <div className="text-mirage-textMuted">Check-in: <span className="text-mirage-text">tap the scanner at the location (no question)</span></div>
          )}
          <div className="text-mirage-textMuted">
            Coordinates: <span className="text-mirage-text font-mono">{activeScan.latitude.toFixed(6)}, {activeScan.longitude.toFixed(6)}</span>
          </div>
        </div>
        <p className="text-[11px] text-mirage-textMuted">
          When the timer hits 0, teams that haven't cleared it lose {activeScan.penaltyPoints} points automatically.
          A new scan can be started after this one ends.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Start security scan" icon={<ShieldAlert className="w-4 h-4 text-red-400" />}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Location name (shown to players)">
          <input className={inputClass} value={form.locationName} onChange={set('locationName')} placeholder="e.g. COS main entrance" />
        </Field>

        <div className="grid grid-cols-2 gap-2">
          <Field label="Latitude">
            <input className={inputClass} value={form.latitude} onChange={set('latitude')} inputMode="decimal" placeholder="30.35..." />
          </Field>
          <Field label="Longitude">
            <input className={inputClass} value={form.longitude} onChange={set('longitude')} inputMode="decimal" placeholder="76.36..." />
          </Field>
        </div>
        <Button type="button" variant="ghost" onClick={useMyLocation} disabled={locating} className="w-full flex items-center justify-center gap-2">
          <Crosshair className="w-3.5 h-3.5" />
          {locating ? 'Getting location…' : 'Use my current location'}
        </Button>

        <div className="grid grid-cols-2 gap-2">
          <Field label="Radius (m)" hint="30 m+ recommended">
            <input className={inputClass} value={form.radiusMeters} onChange={set('radiusMeters')} inputMode="numeric" />
          </Field>
          <Field label="Time limit (min)">
            <input className={inputClass} value={form.timeLimitMinutes} onChange={set('timeLimitMinutes')} inputMode="decimal" />
          </Field>
        </div>

        <Field label="Penalty if not cleared (points)" hint="Taken from every team that hasn't cleared the scan when the timer hits 0. Use 0 for no penalty.">
          <input className={inputClass} value={form.penaltyPoints} onChange={set('penaltyPoints')} inputMode="numeric" />
        </Field>

        <Field label="Question (optional)" hint="Leave question and answer empty: players just tap the scanner at the location.">
          <input className={inputClass} value={form.question} onChange={set('question')} placeholder="e.g. What colour is the door?" />
        </Field>
        <Field label="Answer (optional)" hint="Case, spaces and punctuation are ignored when checking.">
          <input className={inputClass} value={form.answer} onChange={set('answer')} autoComplete="off" />
        </Field>

        {error && <Message kind="error">{error}</Message>}
        {success && <Message kind="success">{success}</Message>}

        <Button type="submit" variant="danger" disabled={busy} className="w-full">
          {busy ? 'Starting…' : 'Start security scan'}
        </Button>
      </form>
    </Card>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-2 rounded-lg bg-mirage-bg border border-mirage-border">
      <div className="text-[10px] uppercase tracking-wider text-mirage-textMuted">{label}</div>
      <div className="font-bold text-mirage-text truncate">{value}</div>
    </div>
  );
}
