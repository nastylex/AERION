export type DashboardTab =
  | 'overview'
  | 'what-we-do'
  | 'projects'
  | 'members'
  | 'onebeat'
  | 'teams';

interface TopNavProps {
  visible: boolean;
  githubUser: {
    login: string;
    avatarUrl: string;
  } | null;
  onJumpToBeat: (beat: 'vision' | 'platform' | 'solution' | 'dashboard', tab?: DashboardTab) => void;
  onOpenPortal: () => void;
}

const NAV_LINKS: Array<{
  label: string;
  beat: 'platform' | 'solution' | 'dashboard';
  tab?: DashboardTab;
}> = [
  { label: 'WHAT WE DO', beat: 'platform', tab: 'what-we-do' },
  { label: 'PROJECTS', beat: 'dashboard', tab: 'projects' },
  { label: 'ONEBEAT', beat: 'dashboard', tab: 'onebeat' },
  { label: 'TEAMS', beat: 'dashboard', tab: 'teams' },
];

export function TopNav({
  visible,
  githubUser,
  onJumpToBeat,
  onOpenPortal,
}: TopNavProps) {
  return (
    <header
      style={{
        height: 'calc(92 * var(--u))',
        opacity: visible ? 1 : 0,
        transition: 'opacity 180ms ease-out',
      }}
      className="fixed inset-x-0 top-0 z-30 flex items-center pointer-events-none"
    >
      <div
        className="relative flex w-full items-center justify-between px-[calc(22*var(--u))] sm:px-[calc(71*var(--u))]"
      >
        {/* Left: Three slanted gold bars + AERION brand name */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onJumpToBeat('vision');
          }}
          className="pointer-events-auto flex items-center gap-[calc(11*var(--u))] whitespace-nowrap shrink-0 text-[#f5f4f7] transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7bd64]"
        >
          <svg
            viewBox="0 0 28 22"
            className="h-[calc(20*var(--u))] w-[calc(26*var(--u))] shrink-0"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="aerionGoldBars" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#f4d898" />
                <stop offset="100%" stopColor="#c8913f" />
              </linearGradient>
            </defs>
            <polygon points="5,20 10,2 14,2 9,20" fill="url(#aerionGoldBars)" />
            <polygon points="12,20 17,2 21,2 16,20" fill="url(#aerionGoldBars)" />
            <polygon points="19,20 24,2 28,2 23,20" fill="url(#aerionGoldBars)" />
          </svg>
          <span
            style={{ fontSize: 'calc(18 * var(--u))' }}
            className="font-medium tracking-[-0.02em] text-[#f5f4f7]"
          >
            AERION
          </span>
        </a>

        {/* Middle links starting at x = 615u on desktop (hidden on portrait / <= 820px) */}
        <nav
          aria-label="Primary navigation"
          style={{ left: 'calc(615 * var(--u))' }}
          className="pointer-events-auto hidden min-[821px]:flex absolute items-center gap-[calc(32*var(--u))]"
        >
          {NAV_LINKS.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onJumpToBeat(item.beat, item.tab)}
              style={{ fontSize: 'calc(12 * var(--u))' }}
              className="whitespace-nowrap shrink-0 font-semibold uppercase tracking-[0.09em] text-[#f5f4f7]/80 transition-colors duration-200 hover:text-[#f7e6c4] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7bd64]"
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Right: Dark pill button */}
        <div className="pointer-events-auto shrink-0">
          {githubUser ? (
            <button
              type="button"
              onClick={onOpenPortal}
              style={{
                backgroundColor: 'rgba(40, 36, 32, 0.82)',
                fontSize: 'calc(12 * var(--u))',
              }}
              className="flex items-center gap-2 whitespace-nowrap shrink-0 rounded-full border border-[#e7bd64]/35 px-[calc(18*var(--u))] py-[calc(10*var(--u))] font-semibold uppercase tracking-[0.09em] text-[#f7e6c4] transition-colors duration-200 hover:border-[#f7e6c4]/65 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7bd64]"
            >
              <img
                src={githubUser.avatarUrl}
                alt={githubUser.login}
                referrerPolicy="no-referrer"
                className="h-4 w-4 rounded-full object-cover"
              />
              <span>@{githubUser.login}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenPortal}
              style={{
                backgroundColor: 'rgba(40, 36, 32, 0.82)',
                fontSize: 'calc(12 * var(--u))',
              }}
              className="whitespace-nowrap shrink-0 rounded-full border border-[#f5f4f7]/12 px-[calc(22*var(--u))] py-[calc(11*var(--u))] font-semibold uppercase tracking-[0.09em] text-[#f5f4f7] transition-colors duration-200 hover:border-[#e7bd64]/50 hover:text-[#f7e6c4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e7bd64]"
            >
              JOIN A TEAM
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
