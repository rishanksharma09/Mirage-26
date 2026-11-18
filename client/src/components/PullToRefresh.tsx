import { useEffect, useRef, useState, ReactNode } from 'react';
import { RotateCw } from 'lucide-react';

const THRESHOLD = 70; // px of (damped) pull needed to refresh
const MAX_PULL = 110;

/**
 * Scroll area with its own pull-to-refresh.
 * The app shell is fixed to the screen (so the browser's pull-to-refresh can't fire);
 * this brings the gesture back: pull down at the top of the content and release to reload.
 */
export function PullToRefresh({ children, className = '' }: { children: ReactNode; className?: string }) {
  const scrollRef = useRef<HTMLElement>(null);
  const startY = useRef<number | null>(null);
  const pullRef = useRef(0);
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const setDistance = (d: number) => {
      pullRef.current = d;
      setPull(d);
    };

    const onStart = (e: TouchEvent) => {
      // Only start a pull when already scrolled to the very top
      startY.current = el.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    };

    const onMove = (e: TouchEvent) => {
      if (startY.current === null) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy <= 0 || el.scrollTop > 0) {
        if (pullRef.current) setDistance(0);
        setDragging(false);
        return;
      }
      setDragging(true);
      setDistance(Math.min(MAX_PULL, dy * 0.5)); // damped, so it feels like resistance
    };

    const onEnd = () => {
      if (startY.current === null) return;
      startY.current = null;
      setDragging(false);
      if (pullRef.current >= THRESHOLD) {
        setRefreshing(true);
        setDistance(THRESHOLD);
        window.location.reload();
      } else {
        setDistance(0);
      }
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  const ready = pull >= THRESHOLD;
  const label = refreshing ? 'REFRESHING…' : ready ? 'RELEASE TO REFRESH' : 'PULL TO REFRESH';

  return (
    <div className="relative flex-1 min-h-0">
      {/* Indicator, revealed above the content as it is pulled down */}
      <div
        aria-live="polite"
        className="absolute top-0 left-0 right-0 flex items-center justify-center gap-2 overflow-hidden pointer-events-none text-[10px] font-bold tracking-[0.2em] text-mirage-textMuted"
        style={{ height: pull, opacity: Math.min(1, pull / THRESHOLD), transition: dragging ? 'none' : 'height 0.2s, opacity 0.2s' }}
      >
        <RotateCw
          className={`w-4 h-4 ${ready ? 'text-mirage-accent' : ''} ${refreshing ? 'animate-spin' : ''}`}
          style={refreshing ? undefined : { transform: `rotate(${(pull / THRESHOLD) * 270}deg)` }}
        />
        {pull > 0 && <span className={ready ? 'text-mirage-text' : ''}>{label}</span>}
      </div>

      <main ref={scrollRef} className={`h-full overflow-y-auto overscroll-none ${className}`}>
        <div
          style={{
            // No transform at rest: a transform would break any position:fixed element inside the pages
            transform: pull ? `translateY(${pull}px)` : undefined,
            transition: dragging ? 'none' : 'transform 0.2s',
          }}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
