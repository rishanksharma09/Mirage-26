import { useEffect, useState } from 'react';
import { Eye, EyeOff, ExternalLink } from 'lucide-react';
import { fetchLeaderboardVisibility, updateLeaderboardVisibility, AdminAuthError } from './adminApi';
import { Card, Button, Message } from './ui';

interface Props {
  onAuthError: () => void;
}

export function LeaderboardVisibilityPanel({ onAuthError }: Props) {
  const [visible, setVisible] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    fetchLeaderboardVisibility()
      .then(setVisible)
      .catch((err) => {
        if (err instanceof AdminAuthError) onAuthError();
        else setError('Could not load leaderboard visibility.');
      });
  }, [onAuthError]);

  const toggle = async () => {
    if (visible === null) return;
    const next = !visible;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await updateLeaderboardVisibility(next);
      setVisible(next);
      setSuccess(next ? 'Leaderboard is now visible to players.' : 'Leaderboard is now hidden from players.');
    } catch (err) {
      if (err instanceof AdminAuthError) onAuthError();
      else setError('Failed to update leaderboard visibility.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Leaderboard Visibility"
      icon={visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
      right={
        <a
          href="/admin/leaderboard"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[10px] text-mirage-accent flex items-center gap-1 hover:underline"
        >
          <ExternalLink className="w-3 h-3" />
          Projector view
        </a>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-mirage-textSecondary">
          When <strong>ON</strong>, players can see the leaderboard in the app. When <strong>OFF</strong>, they see
          a message to visit the LT screen instead.
        </p>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div
              className={`w-10 h-5 rounded-full transition-colors relative ${visible ? 'bg-mirage-accent' : 'bg-mirage-surfaceAlt border border-mirage-border'}`}
            >
              <div
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${visible ? 'translate-x-5' : 'translate-x-0.5'}`}
              />
            </div>
            <span className={`text-xs font-bold ${visible ? 'text-mirage-accent' : 'text-mirage-textMuted'}`}>
              {visible === null ? '…' : visible ? 'VISIBLE' : 'HIDDEN'}
            </span>
          </div>

          <Button
            variant={visible ? 'danger' : 'primary'}
            disabled={busy || visible === null}
            onClick={toggle}
          >
            {busy ? '…' : visible ? 'Hide from players' : 'Show to players'}
          </Button>
        </div>

        {error && <Message kind="error">{error}</Message>}
        {success && <Message kind="success">{success}</Message>}
      </div>
    </Card>
  );
}

