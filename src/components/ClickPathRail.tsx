import { CLICK_PATH_MILESTONES } from '../data/aerionData';

interface ClickPathRailProps {
  activeId: string;
  visitedIds: string[];
  onSelectSection: (id: string) => void;
}

export function ClickPathRail({
  activeId,
  visitedIds,
  onSelectSection,
}: ClickPathRailProps) {
  const activeIndex = Math.max(
    0,
    CLICK_PATH_MILESTONES.findIndex((item) => item.id === activeId),
  );
  const progressRatio =
    CLICK_PATH_MILESTONES.length > 1
      ? activeIndex / (CLICK_PATH_MILESTONES.length - 1)
      : 0;

  return (
    <aside
      aria-label="Click-path section navigation"
      className="fixed left-5 top-1/2 z-30 hidden -translate-y-1/2 xl:flex flex-col"
    >
      <div className="relative flex flex-col gap-3 py-2">
        <div
          className="absolute bottom-4 left-[11px] top-4 w-px bg-white/15"
          aria-hidden="true"
        />
        <div
          className="absolute left-[11px] top-4 w-px bg-blue-400 transition-transform duration-200 origin-top"
          style={{
            height: 'calc(100% - 2rem)',
            transform: `scaleY(${progressRatio})`,
          }}
          aria-hidden="true"
        />

        {CLICK_PATH_MILESTONES.map((milestone) => {
          const isActive = milestone.id === activeId;
          const isVisited = visitedIds.includes(milestone.id);
          return (
            <button
              key={milestone.id}
              type="button"
              onClick={() => onSelectSection(milestone.id)}
              className="group relative flex items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400 rounded-sm"
            >
              <span
                className={`relative z-10 flex h-[23px] w-[23px] shrink-0 items-center justify-center rounded-full border text-[10px] font-mono tabular-nums transition-colors duration-200 ${
                  isActive
                    ? 'border-blue-400 bg-blue-600 text-white'
                    : isVisited
                      ? 'border-white/40 bg-[#0d101a] text-slate-200'
                      : 'border-white/15 bg-[#07080d] text-slate-500 group-hover:border-white/35 group-hover:text-slate-300'
                }`}
              >
                {milestone.stepNumber}
              </span>
              <span
                className={`whitespace-nowrap text-xs font-medium tracking-wide transition-colors duration-200 ${
                  isActive
                    ? 'text-white'
                    : 'text-slate-400 group-hover:text-slate-200'
                }`}
              >
                {milestone.label}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
