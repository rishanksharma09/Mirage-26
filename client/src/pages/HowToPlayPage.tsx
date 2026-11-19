import { Camera } from 'lucide-react';
import { PageTransition, PageHeader } from '../components/ui/shared';
import { Directives } from '../components/Directives';
import { useGame } from '../context/GameContext';

export function HowToPlayPage() {
  const { openPracticeCamera } = useGame();

  return (
    <PageTransition>
      <div className="space-y-5 pb-6">
        <PageHeader title="How to Play" />

        {/* Practice: try the camera with a demo object, any time, no points */}
        <section className="paper relative p-4 pt-5 space-y-3 -rotate-[0.6deg]">
          <span className="tape" aria-hidden="true" />
          <div className="label !tracking-[0.2em] font-bold">TRY IT FIRST</div>
          <h2 className="font-display text-[26px] leading-none uppercase">Practice with the camera</h2>
          <p className="font-type text-[13px] leading-snug text-ink-muted">
            See how finding an object works before the heist. A practice GTA VI disc hides around you: look around until it
            appears, tap it and answer its question. No points, works anywhere, any time.
          </p>
          <button onClick={openPracticeCamera} className="btn btn-ink w-full">
            <Camera className="w-4 h-4" />
            <span>TEST AR CAMERA</span>
          </button>
        </section>

        <Directives />
      </div>
    </PageTransition>
  );
}
