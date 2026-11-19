import { useGame } from '../context/GameContext';

/** How the game is played. Shown on the How to Play tab and on the Brief page before the start. */
export function Directives() {
  const { gameStartedAt, gameEndsAt, gameDurationMs } = useGame();
  const totalMs = gameStartedAt && gameEndsAt ? gameEndsAt - gameStartedAt : gameDurationMs;

  const items = [
    {
      title: `${Math.round(totalMs / 60_000)}-minute heist.`,
      text: 'Crews race to secure as many campus objects as possible before the vault closes. Highest loot wins.',
    },
    {
      title: 'Follow your clues.',
      text: 'When the heist starts, your crew gets up to 3 clues in the Clues tab. Each one points to a hidden object somewhere on campus.',
    },
    {
      title: 'Search with your camera.',
      text: 'Objects can only be found through the camera. Work out where a clue points, go there and tap OPEN CAMERA on the Brief page. Nothing warns you outside the camera: if you are in the right spot, the camera shows "Something is nearby". Look around slowly until the object materialises. Nothing yet? GPS can be off by a few metres: stand still in the open for 10–15 seconds. Keep location on.',
    },
    {
      title: 'Crack the question.',
      text: 'Tap the object in the camera to see its question. A correct answer banks the points and shows your next clue right away; it is also saved in the Clues tab. Too many wrong guesses lock you out for a minute.',
    },
    {
      title: 'Bonus finds & rare loot.',
      text: 'Stumble on an object you had no clue for? It still counts. Rare objects are worth the most, so keep your eyes open.',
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
      <h2 className="label !text-mirage-accent font-bold">OPERATIONAL DIRECTIVES</h2>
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
