import { Camera, Footprints, Radar, Hand, Lightbulb } from 'lucide-react';
import { PageTransition, PageHeader } from '../components/ui/shared';
import { Directives } from '../components/Directives';
import { useGame } from '../context/GameContext';

/** Finding an object, step by step. */
const STEPS = [
  {
    icon: Camera,
    title: 'Open the camera',
    text: 'Tap OPEN CAMERA on the Brief page and keep it open. Objects only ever appear inside the camera.',
  },
  {
    icon: Footprints,
    title: 'Walk around campus',
    text: 'Head where a clue points (Clues tab), or just explore. Any object you pass can turn up.',
  },
  {
    icon: Radar,
    title: '"Something is nearby"',
    text: 'When the camera shows this, stop and turn around slowly. The object appears when you face it.',
  },
  {
    icon: Hand,
    title: 'Tap it & answer',
    text: 'Tap the object and answer its question. You get the points and your next clue.',
  },
];

const TIPS = [
  'Keep the camera open the whole time. Closing it means you can walk right past an object.',
  'Nothing showing at the right spot? Stand still in the open for 10–15 seconds: GPS can be off by a few metres.',
  'Keep location on, and come with a charged phone. The screen stays on while the camera is open.',
];

export function HowToPlayPage() {
  const { openPracticeCamera } = useGame();

  return (
    <PageTransition>
      <div className="space-y-5 pb-6">
        <PageHeader title="How to Play" />

        {/* The one rule to remember */}
        <section className="border-2 border-alarm bg-alarm/10 p-4 space-y-1.5">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-mirage-accent" />
            <span className="label !text-mirage-accent font-bold !tracking-[0.2em]">THE GOLDEN RULE</span>
          </div>
          <h2 className="font-display text-[28px] leading-none uppercase">Keep your camera open</h2>
          <p className="text-[12px] leading-relaxed text-mirage-textSecondary">
            Objects are hidden all over campus and only show up through the camera. Walk around with it open and you
            can find them anywhere, even without a clue.
          </p>
        </section>

        {/* How finding an object works */}
        <section className="space-y-2">
          <h2 className="label !text-mirage-accent font-bold">HOW TO FIND AN OBJECT</h2>
          <ol className="border border-mirage-border divide-y divide-mirage-border">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="flex gap-3 p-3 bg-mirage-surface">
                <div className="shrink-0 w-10 flex flex-col items-center gap-1">
                  <span className="font-display text-xl leading-none text-mirage-accent">{String(i + 1).padStart(2, '0')}</span>
                  <Icon className="w-4 h-4 text-mirage-textMuted" />
                </div>
                <div className="min-w-0">
                  <div className="text-[12px] font-bold uppercase tracking-[0.08em] text-mirage-text">{title}</div>
                  <p className="text-[11px] leading-relaxed text-mirage-textSecondary mt-0.5">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Practice: try the camera with a demo object, any time, no points */}
        <section className="paper relative p-4 pt-5 space-y-3 -rotate-[0.6deg]">
          <span className="tape" aria-hidden="true" />
          <div className="label !tracking-[0.2em] font-bold">TRY IT NOW</div>
          <h2 className="font-display text-[26px] leading-none uppercase">Practice with the camera</h2>
          <p className="font-type text-[13px] leading-snug text-ink-muted">
            A practice GTA VI disc hides around you. Open the camera, turn around slowly until it appears, tap it and
            answer its question. No points, works anywhere, any time.
          </p>
          <button onClick={openPracticeCamera} className="btn btn-ink w-full">
            <Camera className="w-4 h-4" />
            <span>TEST AR CAMERA</span>
          </button>
        </section>

        {/* Tips */}
        <section className="bg-mirage-surface border border-mirage-border p-4 space-y-2.5">
          <h2 className="label !text-mirage-accent font-bold flex items-center gap-1.5">
            <Lightbulb className="w-3.5 h-3.5" /> TIPS
          </h2>
          <ul className="space-y-2 text-[11px] leading-relaxed text-mirage-textSecondary">
            {TIPS.map((tip) => (
              <li key={tip} className="flex gap-2">
                <span className="text-mirage-accent">•</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </section>

        <Directives title="THE RULES" />
      </div>
    </PageTransition>
  );
}
