import { useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { resetAllProgress } from './adminApi';
import { Button, Card, Message } from './ui';

/** Irreversible actions, kept apart at the bottom of the dashboard. */
export function DangerZonePanel({ onChanged }: { onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const reset = async () => {
    setError(null);
    setSuccess(null);
    const typed = window.prompt(
      'RESET ALL PROGRESS\n\n' +
        'For EVERY team this sets the score to 0, deletes all collected objects, clues, score changes and penalties, ' +
        'and gives each team a fresh starting clue.\nTeams and players are kept. This cannot be undone.\n\n' +
        'Type RESET to confirm:'
    );
    if (typed === null) return;
    if (typed.trim() !== 'RESET') return setError('Not reset: you must type RESET exactly.');

    setBusy(true);
    try {
      const result = await resetAllProgress();
      setSuccess(`Progress reset for ${result.teamsReset} team${result.teamsReset === 1 ? '' : 's'}. Phones have been updated.`);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Danger zone" icon={<AlertTriangle className="w-4 h-4 text-red-400" />}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="text-xs text-mirage-textSecondary space-y-0.5">
          <div className="font-bold text-mirage-text">Reset all progress</div>
          <div>
            Every team: score 0, no collected objects, clues and score history cleared, fresh starting clue. Teams and players stay
            signed in. The game clock is not changed.
          </div>
        </div>
        <Button variant="danger" disabled={busy} onClick={reset} className="shrink-0 flex items-center justify-center gap-1.5">
          <RotateCcw className="w-3.5 h-3.5" />
          {busy ? 'Resetting…' : 'Reset all progress'}
        </Button>
      </div>
      {error && <Message kind="error">{error}</Message>}
      {success && <Message kind="success">{success}</Message>}
    </Card>
  );
}
