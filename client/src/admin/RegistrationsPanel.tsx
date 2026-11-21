import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { UserPlus, Pencil, Trash2, Crown, Search, Upload, FileText, CheckCircle2, AlertCircle, X, ChevronDown, ChevronUp } from 'lucide-react';
import {
  AdminAuthError,
  CsvImportResult,
  RegisteredTeam,
  addRegisteredTeam,
  fetchRegisteredTeams,
  importTeamsCsv,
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

  // CSV Import modal state
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);
  const [showDetails, setShowDetails] = useState(false);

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

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      if (typeof content === 'string') {
        setCsvText(content);
        setImportError(null);
      }
    };
    reader.onerror = () => setImportError('Failed to read file.');
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImportSubmit = async () => {
    if (!csvText.trim()) {
      setImportError('Please upload a file or paste CSV/TSV data.');
      return;
    }
    setImportBusy(true);
    setImportError(null);
    try {
      const res = await importTeamsCsv(csvText);
      setImportResult(res);
      await load();
      onChanged();
    } catch (err) {
      if (err instanceof AdminAuthError) {
        onAuthError();
      } else {
        setImportError((err as Error).message || 'Failed to import CSV');
      }
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <Card
      title="Registered teams"
      icon={<UserPlus className="w-4 h-4 text-mirage-accent" />}
      right={
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="text-[10px] uppercase tracking-wider text-mirage-textMuted hidden sm:inline">
            {teams.length} teams · {memberTotal} players
          </span>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setShowImport(true);
              setImportResult(null);
              setImportError(null);
            }}
            className="!py-1 !px-2.5 text-xs flex items-center gap-1.5 border border-mirage-border hover:border-mirage-accent"
          >
            <Upload className="w-3.5 h-3.5 text-mirage-accent" />
            Import CSV
          </Button>
        </div>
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

      {/* CSV Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-2xl bg-mirage-surface border border-mirage-border rounded-2xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-mirage-accent" />
                <h3 className="text-sm font-bold uppercase tracking-wider text-mirage-text">Import Teams from CSV / TSV</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="p-1.5 rounded-lg text-mirage-textMuted hover:text-white hover:bg-mirage-bg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-mirage-textMuted leading-relaxed">
              Upload a <code className="text-mirage-accent font-mono">.csv</code> / <code className="text-mirage-accent font-mono">.tsv</code> file or paste rows copied directly from Google Sheets / Excel.
              <br />
              • If a team is not in the DB, it will be created with its members.
              <br />
              • If a team already exists, only new members will be appended (existing members are preserved).
            </p>

            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <label className="cursor-pointer inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-mirage-bg border border-mirage-border hover:border-mirage-accent text-xs font-medium text-mirage-text transition-colors">
                  <Upload className="w-3.5 h-3.5 text-mirage-accent" />
                  Choose File (.csv, .tsv, .txt)
                  <input type="file" accept=".csv,.tsv,.txt" onChange={handleFileUpload} className="hidden" />
                </label>
                {csvText && (
                  <span className="text-[11px] text-mirage-textMuted">
                    Data loaded ({csvText.split('\n').filter((l) => l.trim()).length} lines)
                  </span>
                )}
              </div>

              <textarea
                className={`${inputClass} min-h-[160px] font-mono text-xs`}
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setImportError(null);
                }}
                placeholder="Paste tab-separated or comma-separated registrations here...&#10;e.g.&#10;Name&#9;Phone&#9;Email&#9;College&#9;Event&#9;Team&#9;Team Invite Code...&#10;John&#9;9999999999&#9;john@thapar.edu&#9;TIET&#9;Mirage&#9;Alpha&#9;ABC123"
                spellCheck={false}
              />
            </div>

            {importError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-all">{importError}</span>
              </div>
            )}

            {importResult && (
              <div className="space-y-2 p-3.5 rounded-xl bg-mirage-bg border border-mirage-border text-xs">
                <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  Import completed!
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center">
                  <div className="p-2 rounded-lg bg-mirage-surface border border-mirage-border">
                    <div className="text-base font-bold text-mirage-accent">{importResult.teamsCreated}</div>
                    <div className="text-[10px] text-mirage-textMuted uppercase">Teams Created</div>
                  </div>
                  <div className="p-2 rounded-lg bg-mirage-surface border border-mirage-border">
                    <div className="text-base font-bold text-emerald-400">{importResult.teamsUpdated}</div>
                    <div className="text-[10px] text-mirage-textMuted uppercase">Teams Updated</div>
                  </div>
                  <div className="p-2 rounded-lg bg-mirage-surface border border-mirage-border">
                    <div className="text-base font-bold text-cyan-400">{importResult.membersAdded}</div>
                    <div className="text-[10px] text-mirage-textMuted uppercase">New Members</div>
                  </div>
                  <div className="p-2 rounded-lg bg-mirage-surface border border-mirage-border">
                    <div className="text-base font-bold text-mirage-textMuted">{importResult.teamsUnchanged}</div>
                    <div className="text-[10px] text-mirage-textMuted uppercase">Unchanged</div>
                  </div>
                </div>

                {importResult.errors.length > 0 && (
                  <div className="mt-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5 text-[11px]">
                      <AlertCircle className="w-3.5 h-3.5" /> Warnings / Ignored rows:
                    </div>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px] max-h-24 overflow-y-auto">
                      {importResult.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {importResult.details.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowDetails(!showDetails)}
                      className="text-[11px] text-mirage-textMuted hover:text-white flex items-center gap-1"
                    >
                      {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      {showDetails ? 'Hide' : 'Show'} team breakdown ({importResult.details.length})
                    </button>
                    {showDetails && (
                      <div className="mt-2 max-h-40 overflow-y-auto space-y-1 pr-1 font-mono text-[11px]">
                        {importResult.details.map((d, i) => (
                          <div key={i} className="p-1.5 rounded bg-mirage-surface border border-mirage-border flex justify-between items-center">
                            <span className="font-sans font-medium text-mirage-text truncate max-w-[200px]">{d.teamName}</span>
                            <span className="text-[10px]">
                              {d.action === 'created' && (
                                <span className="text-mirage-accent">Created ({d.totalMembers} members)</span>
                              )}
                              {d.action === 'updated' && (
                                <span className="text-emerald-400">+{d.addedMembers.length} member(s) (total {d.totalMembers})</span>
                              )}
                              {d.action === 'unchanged' && (
                                <span className="text-mirage-textMuted">Unchanged ({d.totalMembers} members)</span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-mirage-border">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setShowImport(false);
                  setCsvText('');
                  setImportResult(null);
                  setImportError(null);
                }}
                disabled={importBusy}
              >
                {importResult ? 'Close' : 'Cancel'}
              </Button>
              <Button
                type="button"
                onClick={handleImportSubmit}
                disabled={importBusy || !csvText.trim()}
              >
                {importBusy ? 'Importing…' : 'Import & Merge Teams'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
