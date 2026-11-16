import { FormEvent, useEffect, useState } from 'react';
import { Flame, Crosshair, Square } from 'lucide-react';
import type { HotZone } from '@mirage/shared';
import { previewHotZone, startHotZone, endHotZone, HotZonePreview } from './adminApi';
import { Button, Card, Field, Message, formatCountdown, inputClass, useNow } from './ui';

interface Props {
  activeHotZone: HotZone | null;
  serverOffsetMs: number;
  onChanged: () => void;
}

/** Start a Hot Zone (objects inside score extra for a while), or watch / end the active one. */
export function HotZonePanel({ activeHotZone, serverOffsetMs, onChanged }: Props) {
  const now = useNow() + serverOffsetMs;
  const [form, setForm] = useState({ name: '', latitude: '', longitude: '', radiusMeters: '80', minutes: '10', multiplier: '2' });
  const [preview, setPreview] = useState<HotZonePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const active = activeHotZone && activeHotZone.endsAt > now ? activeHotZone : null;

  // Live preview: how many objects the area covers (pick zones with several objects)
  const lat = Number(form.latitude);
  const lon = Number(form.longitude);
  const radius = Number(form.radiusMeters);
  const canPreview = !!form.latitude && !!form.longitude && Number.isFinite(lat) && Number.isFinite(lon) && radius > 0;
  useEffect(() => {
    if (!canPreview) return setPreview(null);
    const t = setTimeout(() => {
      previewHotZone(lat, lon, radius).then(setPreview).catch(() => setPreview(null));
    }, 300);
    return () => clearTimeout(t);
  }, [canPreview, lat, lon, radius]);

  const useMyLocation = () => {
    if (!navigator.geolocation) return setError('This browser has no location access.');
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({ ...f, latitude: pos.coords.latitude.toFixed(7), longitude: pos.coords.longitude.toFixed(7) }));
        setLocating(false);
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
      name: form.name.trim(),
      latitude: lat,
      longitude: lon,
      radiusMeters: radius,
      minutes: Number(form.minutes),
      multiplier: Number(form.multiplier),
    };
    if (!input.name) return setError('Give the zone a name players will recognise, e.g. "Library lawns".');
    if (!canPreview) return setError('Latitude, longitude and a positive radius are required.');
    if (!(input.minutes > 0)) return setError('Duration must be a positive number of minutes.');
    if (preview && preview.count === 0 && !window.confirm('No objects are inside this area, so it will have no effect. Start anyway?')) return;
    const replacing = active ? `\n\n"${active.name}" is still running and will be replaced.` : '';
    if (
      !window.confirm(
        `Start Hot Zone "${input.name}"?\n\n×${input.multiplier} points for ${input.minutes} min on ${preview?.count ?? '?'} objects ` +
          `within ${input.radiusMeters} m.\nDoesn't stack with Double Loot (the higher one applies).${replacing}`
      )
    )
      return;

    setBusy(true);
    try {
      const zone = await startHotZone(input);
      setSuccess(`Hot Zone "${zone.name}" is live (${zone.objectsInside} objects).`);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const end = async () => {
    if (!active || !window.confirm(`End Hot Zone "${active.name}" now?`)) return;
    setBusy(true);
    setError(null);
    try {
      await endHotZone();
      setSuccess('Hot Zone ended.');
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Hot Zone"
      icon={<Flame className="w-4 h-4 text-orange-400" />}
      right={
        active ? (
          <span className="text-lg font-black font-display text-orange-400">{formatCountdown(active.endsAt - now)}</span>
        ) : (
          <span className="text-[10px] uppercase tracking-wider text-mirage-textMuted">None active</span>
        )
      }
    >
      {active && (
        <div className="p-3 rounded-lg bg-orange-500/10 border border-orange-500/30 text-xs text-orange-200 space-y-2">
          <div>
            <strong>{active.name}</strong>: ×{active.multiplier} on {active.objectsInside} objects within {active.radiusMeters} m
          </div>
          <Button type="button" variant="danger" disabled={busy} onClick={end} className="w-full flex items-center justify-center gap-1.5">
            <Square className="w-3.5 h-3.5" /> End Hot Zone now
          </Button>
        </div>
      )}

      <form onSubmit={submit} className="space-y-3">
        <Field label="Zone name (shown to players)">
          <input className={inputClass} value={form.name} onChange={set('name')} placeholder="e.g. Library lawns" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Latitude">
            <input className={inputClass} value={form.latitude} onChange={set('latitude')} inputMode="decimal" />
          </Field>
          <Field label="Longitude">
            <input className={inputClass} value={form.longitude} onChange={set('longitude')} inputMode="decimal" />
          </Field>
        </div>
        <Button type="button" variant="ghost" onClick={useMyLocation} disabled={locating} className="w-full flex items-center justify-center gap-2">
          <Crosshair className="w-3.5 h-3.5" />
          {locating ? 'Getting location…' : 'Use my current location'}
        </Button>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Radius (m)">
            <input className={inputClass} value={form.radiusMeters} onChange={set('radiusMeters')} inputMode="numeric" />
          </Field>
          <Field label="Minutes">
            <input className={inputClass} value={form.minutes} onChange={set('minutes')} inputMode="numeric" />
          </Field>
          <Field label="Points">
            <select className={inputClass} value={form.multiplier} onChange={set('multiplier')}>
              <option value="1.5">×1.5</option>
              <option value="2">×2</option>
              <option value="3">×3</option>
            </select>
          </Field>
        </div>

        {preview && (
          <div className={`text-[11px] ${preview.count === 0 ? 'text-amber-300' : 'text-mirage-textSecondary'}`}>
            {preview.count === 0 ? (
              'No objects inside this area. Make it bigger or move it.'
            ) : (
              <>
                <strong>{preview.count}</strong> object{preview.count === 1 ? '' : 's'} inside:{' '}
                {preview.objects
                  .slice(0, 6)
                  .map((o) => o.location)
                  .join(', ')}
                {preview.count > 6 ? '…' : ''}
              </>
            )}
          </div>
        )}

        {error && <Message kind="error">{error}</Message>}
        {success && <Message kind="success">{success}</Message>}

        <Button
          type="submit"
          variant="warning"
          disabled={busy}
          className="w-full !bg-orange-500 hover:!bg-orange-600 flex items-center justify-center gap-1.5"
        >
          <Flame className="w-3.5 h-3.5" />
          {busy ? 'Starting…' : active ? 'Replace Hot Zone' : 'Start Hot Zone'}
        </Button>
      </form>
    </Card>
  );
}
