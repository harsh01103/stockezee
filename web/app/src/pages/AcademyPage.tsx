import type { Page } from '@/App';
import { OptionsAcademy } from '@/features/academy/OptionsAcademy';
import { useDemoLab } from '@/features/demo/useDemoLab';

/** Stand-alone home for the Options Academy (the same course is also a tab inside the Demo Lab). */
export function AcademyPage({ onPageChange }: { onPageChange: (page: Page) => void }) {
  const lab = useDemoLab();
  const toTerminal = (i?: number) => {
    if (i != null) {
      // Lessons point at minutes of the bundled 23 Jun 2026 day; map them onto the multi-day timeline.
      lab.seekPreviewMinute(i);
      lab.setTf(5);
    }
    // Let the replay position persist before the Demo Lab mounts and reads it.
    window.setTimeout(() => onPageChange('demo-lab'), 30);
  };
  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 pb-16 pt-6 sm:px-6" data-testid="academy-page">
      <OptionsAcademy lab={lab} jumpTo={(i) => toTerminal(i)} onOpenTerminal={() => toTerminal()} />
    </div>
  );
}
