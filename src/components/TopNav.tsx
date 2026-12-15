interface TopNavProps {
  githubUser: {
    login: string;
    avatarUrl: string;
  } | null;
  onNavigate: (id: string) => void;
  onSelectJoin: () => void;
  onOpenPortal: () => void;
}

const NAV_ITEMS = [
  { id: 'what-we-do', label: 'What We Do' },
  { id: 'projects', label: 'Projects' },
  { id: 'onebeat', label: 'OneBeat' },
  { id: 'teams', label: 'Teams' },
  { id: 'join', label: 'Join Us' },
];

export function TopNav({
  githubUser,
  onNavigate,
  onSelectJoin,
  onOpenPortal,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07080d]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3.5">
        <a
          href="#vision"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('vision');
          }}
          className="flex items-center gap-3 whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-400"
        >
          <img
            src="/media/logo.png"
            alt="AERION mark"
            className="h-7 w-7 rounded-sm object-contain"
          />
          <span>AERION</span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
        >
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(item.id);
              }}
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white hover:underline underline-offset-4"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="shrink-0">
          {githubUser ? (
            <button
              type="button"
              onClick={onOpenPortal}
              className="flex items-center gap-2 whitespace-nowrap shrink-0 rounded-md border border-white/20 bg-white/10 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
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
              onClick={onSelectJoin}
              className="whitespace-nowrap shrink-0 rounded-md bg-white px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Join a Team
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
