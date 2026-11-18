import { PageTransition, PageHeader } from '../components/ui/shared';
import { Directives } from '../components/Directives';

export function HowToPlayPage() {
  return (
    <PageTransition>
      <div className="space-y-5 pb-6">
        <PageHeader title="How to Play" />
        <Directives />
      </div>
    </PageTransition>
  );
}
