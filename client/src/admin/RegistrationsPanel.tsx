import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { UserPlus, Pencil, Trash2, Crown, Search } from 'lucide-react';
import {
  AdminAuthError,
  RegisteredTeam,
  addRegisteredTeam,
  fetchRegisteredTeams,
  removeRegisteredTeam,
  updateRegisteredTeam,
} from './adminApi';
import { Button, Card, Field, Message, inputClass } from './ui';

interface Props {
  /** Called after any change, so the game team list refreshes too. */
  onChanged: () => void;
  onAuthError: () => void;
}

/** Splits pasted emails on new lines, commas, semicolons or spaces. */
const parseEmails = (text: string) =>
  text
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);

/**
 * Add, edit and remove the teams allowed to play. Members sign in with Google using
 * one of these emails; their game team is created on the first login.
 */
export function RegistrationsPanel({ onChanged, onAuthError }: Props) {
  const [teams, setTeams] = useState<RegisteredTeam[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState('');

  // Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [emailsText, setEmailsText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fail = useCallback(
    (err: unknown) => {
      if (err instanceof AdminAuthError) onAuthError();
      else setError((err as Error).message);
    },
    [onAuthError]
  );

  const load = useCallback(async () => {
    try {
      setTeams(await fetchRegisteredTeams());
      setLoaded(true);
    } catch (err) {
      fail(err);
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCode('');
    setEmailsText('');
  };

  const startEdit = (t: RegisteredTeam) => {
    setEditingId(t.teamId);
    setName(t.name);
    setCode(t.code);
    setEmailsText(t.members.map((m) => m.email).join('\n'));
    setError(null);
    setSuccess(null);
    document.getElementById('registration-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const emails = parseEmails(emailsText);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!name.trim()) return setError('Enter a team name.');
    if (emails.length === 0) return setError('Add at least one member email.');

    setBusy(true);
    try {
      const input = { name: name.trim(), code: code.trim() || undefined, emails };
      const saved = editingId ? await updateRegisteredTeam(editingId, input) : await addRegisteredTeam(input);
      setSuccess(
        `${editingId ? 'Updated' : 'Added'} ${saved.name} (code ${saved.code}, ${saved.members.length} member${
          saved.members.length === 1 ? '' : 's'
        }). They can sign in with Google now.`
      );
      resetForm();
      await load();
      onChanged();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (t: RegisteredTeam) => {
    const note = t.inGame
      ? '\n\nThis team has already played. Its score stays on the leaderboard, but members will not be able to sign in again.'
      : '';
    if (!window.confirm(`Remove ${t.name}? Its ${t.members.length} member(s) will no longer be able to sign in.${note}`)) return;
    setError(null);
    setSuccess(null);
    try {
      await removeRegisteredTeam(t.teamId);
      if (editingId === t.teamId) resetForm();
      setSuccess(`Removed ${t.name}.`);
      await load();
      onChanged();
    } catch (err) {
      fail(err);
    }
  };

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.members.some((m) => m.email.includes(q))
    );
  }, [teams, filter]);

  const memberTotal = teams.reduce((n, t) => n + t.members.length, 0);

  return (
    <Card
      title="Registered teams"
      icon={<UserPlus className="w-4 h-4 text-mirage-accent" />}
      right={
        <span className="text-[10px] uppercase tracking-wider text-mirage-textMuted">
          {teams.length} teams · {memberTotal} players
        </span>
      }
    >
      <div className="grid md:grid-cols-2 gap-4 items-start">
        {/* Add / edit form */}
        <form id="registration-form" onSubmit={submit} className="space-y-3">
          <p className="text-[11px] text-mirage-textMuted">
            {editingId
              ? 'Editing a team. Saving replaces its name, code and member list.'
              : 'Add a team. Members sign in with Google using these emails.'}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <Field label="Team name">
                <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Night Owls" maxLength={128} />
              </Field>
            </div>
            <Field label="Code (optional)">
              <input
                className={inputClass}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Auto"
                maxLength={32}
              />
            </Field>
          </div>
          <Field label={`Member emails (${emails.length})`} hint="One per line, or separated by commas. The first email is the team leader.">
            <textarea
              className={`${inputClass} min-h-[110px] font-mono`}
              value={emailsText}
              onChange={(e) => setEmailsText(e.target.value)}
              placeholder={'leader@gmail.com\nmember2@gmail.com\nmember3@gmail.com'}
              spellCheck={false}
              autoCapitalize="off"
            />
          </Field>

          {error && <Message kind="error">{error}</Message>}
          {success && <Message kind="success">{success}</Message>}

          <div className="flex gap-2">
            <Button type="submit" disabled={busy} className="flex-1">
              {busy ? 'Saving…' : editingId ? 'Save changes' : 'Add team'}
            </Button>
            {editingId && (
              <Button type="button" variant="ghost" onClick={resetForm} disabled={busy}>
                Cancel
              </Button>
            )}
          </div>
        </form>

        {/* List */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-mirage-textMuted" />
            <input
              className={`${inputClass} pl-8`}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search team, code or email"
            />
          </div>
          <div className="max-h-[420px] overflow-y-auto space-y-2 pr-1">
            {!loaded && <p className="text-xs text-mirage-textMuted">Loading…</p>}
            {loaded && visible.length === 0 && (
              <p className="text-xs text-mirage-textMuted">{teams.length === 0 ? 'No teams registered yet.' : 'No match.'}</p>
            )}
            {visible.map((t) => (
              <div
                key={t.teamId}
                className={`p-3 rounded-lg border ${
                  editingId === t.teamId ? 'border-mirage-accent bg-mirage-accent/5' : 'border-mirage-border bg-mirage-bg'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{t.name}</div>
                    <div className="text-[10px] uppercase tracking-wider text-mirage-textMuted">
                      {t.code} · {t.inGame ? `in game · ${t.score} pts` : 'not signed in yet'}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button type="button" variant="ghost" onClick={() => startEdit(t)} aria-label={`Edit ${t.name}`} className="!px-2">
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => remove(t)} aria-label={`Remove ${t.name}`} className="!px-2 hover:!text-red-400">
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
                <ul className="mt-2 space-y-0.5 text-[11px] text-mirage-textSecondary font-mono">
                  {t.members.map((m) => (
                    <li key={m.email} className="flex items-center gap-1.5 truncate">
                      {m.isLeader ? <Crown className="w-3 h-3 text-amber-400 shrink-0" /> : <span className="w-3 shrink-0" />}
                      <span className="truncate">{m.email}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
