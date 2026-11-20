import { useGame } from '../context/GameContext';
import { formatDurationAdjective } from './ui/shared';

/** How the game is played. Shown on the How to Play tab and on the Brief page before the start. */
export function Directives({ title = 'OPERATIONAL DIRECTIVES' }: { title?: string }) {
  const { gameStartedAt, gameEndsAt, gameDurationMs } = useGame();
  const totalMs = gameStartedAt && gameEndsAt ? gameEndsAt - gameStartedAt : gameDurationMs;

  const items = [
    {
      title: `${formatDurationAdjective(totalMs)} heist.`,
      text: 'Crews race to secure as many campus objects as possible before the vault closes. Highest loot wins.',
    },
    {
      title: 'Keep your camera open.',
      text: 'Objects only appear inside the camera; the app never alerts you outside it. Tap OPEN CAMERA on the Brief page and keep it open while you walk.',
    },
    {
      title: 'Follow clues, or explore.',
      text: 'Your crew has up to 3 clues in the Clues tab, each pointing to a hidden object. Any object you pass on the way counts too.',
    },
    {
      title: '"Something is nearby".',
      text: 'When the camera shows this, stop and turn around slowly until the object appears. Nothing yet? Stand still in the open for 10–15 seconds.',
    },
    {
      title: 'Crack the question.',
      text: 'Tap the object to see its question. A correct answer banks the points and shows your next clue (also saved in the Clues tab). Too many wrong guesses lock you out for a minute.',
    },
    {
      title: 'Rare loot.',
      text: 'Rare objects are worth the most, so keep your eyes open.',
    },
    {
      title: 'Power-ups.',
      text: 'The organisers can switch on Double Loot at any time: every object secured while it is active scores 2× points. Watch for the alert and move fast.',
    },
    {
      title: 'Hot Zones.',
      text: 'A Hot Zone may open on part of campus for a few minutes. Objects inside it score extra points while it lasts.',
    },
  ];

  return (
    <section className="bg-mirage-surface border border-mirage-border p-4 space-y-3">
      <h2 className="label !text-mirage-accent font-bold">{title}</h2>
      <ol className="space-y-2.5 text-[11px] text-mirage-textSecondary leading-relaxed">
        {items.map((d, i) => (
          <li key={d.title} className="flex gap-2.5">
            <span className="font-display text-base text-mirage-accent leading-none">{String(i + 1).padStart(2, '0')}</span>
            <span>
              <strong className="text-mirage-text">{d.title}</strong> {d.text}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
