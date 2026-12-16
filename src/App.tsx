import { useCallback, useEffect, useRef, useState } from 'react';
import { TopNav, type DashboardTab } from './components/TopNav';
import {
  EnergyFibresCanvas,
  type StoryVisualState,
} from './components/EnergyFibresCanvas';
import { ScrambleText } from './components/ScrambleText';
import { AerionDashboardCard } from './components/AerionDashboardCard';
import {
  ApplicationPortal,
  type GitHubAuthStatus,
  type GitHubPublicUser,
} from './components/ApplicationPortal';
import {
  STORY_TRACKS,
  clamp01,
  scrollToTau,
  smoothstep,
  tauToScroll,
} from './lib/keyframes';

const INITIAL_AUTH: GitHubAuthStatus = {
  connected: false,
  configured: false,
  isAdmin: false,
  adminRepo: 'nastylex/AERION',
  issueAutomationEnabled: false,
  user: null,
};

function readSavedTeam(): 'RED' | 'BLUE' {
  try {
    const param = new URLSearchParams(window.location.search).get('join');
    if (param === 'RED' || param === 'BLUE') return param;
    const saved = window.localStorage.getItem('aerion_selected_team');
    return saved === 'RED' ? 'RED' : 'BLUE';
  } catch {
    return 'BLUE';
  }
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function EyebrowRing() {
  return (
    <span
      className="inline-block h-[14px] w-[14px] shrink-0 rounded-full border-[1.5px] border-[#e7bd64]"
      aria-hidden="true"
    />
  );
}

export function App() {
  const [selectedTeam, setSelectedTeam] = useState<'RED' | 'BLUE'>(readSavedTeam);
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');
  const [portalOpen, setPortalOpen] = useState(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('join');
      return param === 'RED' || param === 'BLUE';
    } catch {
      return false;
    }
  });
  const [authStatus, setAuthStatus] = useState<GitHubAuthStatus>(INITIAL_AUTH);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Discrete UI state synced smoothly from the rAF loop only when active/needed
  const [navVisible, setNavVisible] = useState(false);
  const [heroScrambleElapsed, setHeroScrambleElapsed] = useState(0);
  const [heroCtaClip, setHeroCtaClip] = useState(0);
  const [heroBodyOpacity, setHeroBodyOpacity] = useState(0);
  const [heroDemoOpacity, setHeroDemoOpacity] = useState(0);
  const [secBElapsed, setSecBElapsed] = useState(0);
  const [secCElapsed, setSecCElapsed] = useState(0);
  const [activeBeat, setActiveBeat] = useState<'vision' | 'platform' | 'solution' | 'dashboard'>('vision');

  const heroBoxRef = useRef<HTMLDivElement | null>(null);
  const secBBoxRef = useRef<HTMLDivElement | null>(null);
  const secCBoxRef = useRef<HTMLDivElement | null>(null);
  const dashBoxRef = useRef<HTMLDivElement | null>(null);

  const storyRef = useRef<StoryVisualState>({
    scrollS: 0,
    tau: 3.2,
    introSec: 0,
  });

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as GitHubAuthStatus;
        setAuthStatus((prev) => {
          if (!data.user && prev.authMethod === 'public_lookup' && prev.user) {
            return {
              ...data,
              connected: true,
              authMethod: 'public_lookup',
              isAdmin: false,
              user: prev.user,
            };
          }
          return data;
        });
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (
        window.location.pathname === '/' &&
        params.has('code') &&
        params.has('state')
      ) {
        window.location.replace(`/auth/callback${window.location.search}`);
        return;
      }
    } catch {
      // Ignore URL parsing errors
    }
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  // Unified rAF loop: Lenis-style scroll smoothing (150ms tau) + DOM transforms + scrambles
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReducedMotion(prefersReduced);

    let sSm = 0;
    let lastTime = performance.now();
    const introStart = performance.now();
    let lastUiSync = 0;
    let secBStartTauElapsed = 0;
    let secCStartTauElapsed = 0;
    let rafId = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const kPx = Math.max(120, window.innerHeight * 0.22);
      const targetS = clamp01(window.scrollY / (18 * kPx)) * 18;

      if (prefersReduced) {
        sSm = targetS;
      } else {
        sSm = targetS + (sSm - targetS) * Math.exp(-dt / 0.15);
      }

      const tau = scrollToTau(sSm);
      const introSec = prefersReduced ? 3.5 : (now - introStart) * 0.001;

      storyRef.current.scrollS = sSm;
      storyRef.current.tau = tau;
      storyRef.current.introSec = introSec;

      // Apply exact compositor GPU transforms directly to text & dashboard containers
      if (heroBoxRef.current) {
        const heroExit = STORY_TRACKS.heroExit.eval(tau);
        const slideVh = -75 * heroExit;
        heroBoxRef.current.style.transform = `translate3d(0, ${slideVh}vh, 0)`;
        heroBoxRef.current.style.opacity = String(1 - heroExit);
        heroBoxRef.current.style.pointerEvents = heroExit > 0.75 ? 'none' : 'auto';
      }

      if (secBBoxRef.current) {
        const enter = STORY_TRACKS.secBEnter.eval(tau);
        const exit = STORY_TRACKS.secBExit.eval(tau);
        const vis = enter * (1 - exit);
        const slideVh = (1 - enter) * 14 - exit * 75;
        secBBoxRef.current.style.transform = `translate3d(0, ${slideVh}vh, 0)`;
        secBBoxRef.current.style.opacity = String(vis);
        secBBoxRef.current.style.pointerEvents = vis > 0.25 ? 'auto' : 'none';
      }

      if (secCBoxRef.current) {
        const enter = STORY_TRACKS.secCEnter.eval(tau);
        const exit = STORY_TRACKS.secCExit.eval(tau);
        const vis = enter * (1 - exit);
        const slideVh = (1 - enter) * 12 - exit * 75;
        secCBoxRef.current.style.transform = `translate3d(0, ${slideVh}vh, 0)`;
        secCBoxRef.current.style.opacity = String(vis);
        secCBoxRef.current.style.pointerEvents = vis > 0.25 ? 'auto' : 'none';
      }

      if (dashBoxRef.current) {
        const dashRise = STORY_TRACKS.dashRise.eval(tau);
        const dashFade = smoothstep(19.25, 19.75, tau);
        const yVh = (1 - dashRise) * 62;
        const tiltDeg = (1 - dashRise) * 48;
        dashBoxRef.current.style.transform = `perspective(calc(1400 * var(--u))) translate3d(0, ${yVh}vh, 0) rotateX(${tiltDeg}deg)`;
        dashBoxRef.current.style.opacity = String(dashFade);
        dashBoxRef.current.style.pointerEvents = dashFade > 0.35 ? 'auto' : 'none';
      }

      // Track B & C scramble progress smoothly while active
      if (tau >= 4.78) {
        secBStartTauElapsed = Math.min(2.5, secBStartTauElapsed + dt);
      } else {
        secBStartTauElapsed = 0;
      }

      if (tau >= 13.95) {
        secCStartTauElapsed = Math.min(2.5, secCStartTauElapsed + dt);
      } else {
        secCStartTauElapsed = 0;
      }

      if (now - lastUiSync > 32) {
        lastUiSync = now;
        setNavVisible(introSec >= 0.067 || prefersReduced);
        setHeroScrambleElapsed(prefersReduced ? 3 : Math.max(0, introSec - 0.13));
        setHeroCtaClip(
          prefersReduced
            ? 1
            : easeOutCubic((introSec - 0.83) / (1.13 - 0.83)),
        );
        setHeroBodyOpacity(
          prefersReduced ? 1 : clamp01((introSec - 0.97) / (1.3 - 0.97)),
        );
        setHeroDemoOpacity(
          prefersReduced ? 1 : clamp01((introSec - 1.17) / (1.3 - 1.17)),
        );
        setSecBElapsed(prefersReduced ? 3 : secBStartTauElapsed);
        setSecCElapsed(prefersReduced ? 3 : secCStartTauElapsed);

        if (tau >= 18.8) setActiveBeat('dashboard');
        else if (tau >= 13.2) setActiveBeat('solution');
        else if (tau >= 4.4) setActiveBeat('platform');
        else setActiveBeat('vision');
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleJumpToBeat = (
    beat: 'vision' | 'platform' | 'solution' | 'dashboard',
    tab?: DashboardTab,
  ) => {
    if (tab) setDashboardTab(tab);

    const targetTau =
      beat === 'vision'
        ? 3.2
        : beat === 'platform'
          ? 5.7
          : beat === 'solution'
            ? 14.5
            : 22.6;

    const targetS = tauToScroll(targetTau);
    const kPx = Math.max(120, window.innerHeight * 0.22);
    const targetY = targetS * kPx;

    window.scrollTo({
      top: targetY,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  const handleChooseTeam = (team: 'RED' | 'BLUE') => {
    setSelectedTeam(team);
    try {
      window.localStorage.setItem('aerion_selected_team', team);
    } catch {
      // Ignore storage restrictions
    }
    setPortalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#0e0904] text-[#f5f4f7]">
      {/* Scroll track determining story progression length (18 units * 22vh + 100vh) */}
      <div
        id="track"
        aria-hidden="true"
        style={{ height: 'calc(18 * 22vh + 100vh)' }}
      />

      {/* Single fixed stage */}
      <div id="stage" className="fixed inset-0 overflow-hidden">
        <EnergyFibresCanvas storyRef={storyRef} />

        <TopNav
          visible={navVisible}
          githubUser={authStatus.user}
          onJumpToBeat={handleJumpToBeat}
          onOpenPortal={() => setPortalOpen(true)}
        />

        {/* MOMENT 1: HERO (left 71u, vertically centred minus 185u; mobile bottom 12vh) */}
        <div
          ref={heroBoxRef}
          className="fixed inset-0 z-10 pointer-events-none flex items-end min-[821px]:items-center"
        >
          <div
            className="w-full px-[22px] pb-[12vh] min-[821px]:pb-0 min-[821px]:px-0 min-[821px]:ml-[calc(71*var(--u))] min-[821px]:-mt-[calc(185*var(--u))] max-w-[560px]"
          >
            <div className="flex items-center gap-2.5 text-[11px] font-medium uppercase tracking-[0.24em] text-[#e7bd64]">
              <EyebrowRing />
              <ScrambleText
                text="AERION FOUNDATION · UGANDA"
                elapsed={heroScrambleElapsed}
                reducedMotion={reducedMotion}
              />
            </div>

            <h1
              className="mt-4 text-[clamp(2.2rem,5.2vw,calc(50*var(--u)))] font-normal leading-[1.1] tracking-[-0.022em] text-[#f5f4f7]"
            >
              <span className="block">
                <ScrambleText
                  text="Technology"
                  elapsed={heroScrambleElapsed}
                  delay={0.05}
                  reducedMotion={reducedMotion}
                />
              </span>
              <span className="block">
                <ScrambleText
                  text="Reimagined."
                  elapsed={heroScrambleElapsed}
                  delay={0.32}
                  reducedMotion={reducedMotion}
                />
              </span>
            </h1>

            <p
              style={{ opacity: heroBodyOpacity }}
              className="mt-5 max-w-[440px] text-sm sm:text-[calc(15*var(--u))] leading-[1.55] text-[rgba(245,244,247,0.62)]"
            >
              A resilient ecosystem for software platforms, low-latency LTE, and
              mesh telecom infrastructure—built cleanly for real reach without
              limits.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              {/* White pill with gold radial + disc wipe open */}
              <button
                type="button"
                onClick={() => setPortalOpen(true)}
                style={{
                  clipPath: `inset(0 ${Math.round((1 - heroCtaClip) * 100)}% 0 0)`,
                }}
                className="pointer-events-auto inline-flex items-center gap-3 whitespace-nowrap rounded-full bg-[#f5f4f7] py-2 pl-5 pr-2 text-xs font-semibold uppercase tracking-[0.09em] text-[#151210] transition-transform duration-200 hover:-translate-y-[1px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7bd64]"
              >
                <span>JOIN A TEAM</span>
                <span
                  style={{
                    background:
                      'radial-gradient(circle at 35% 35%, #f7e6c4, #e7bd64 60%, #a56e36 100%)',
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium text-[#151210]"
                  aria-hidden="true"
                >
                  +
                </span>
              </button>

              {/* Dark pill secondary action */}
              <button
                type="button"
                onClick={() => handleJumpToBeat('dashboard', 'projects')}
                style={{
                  backgroundColor: 'rgba(40, 36, 32, 0.82)',
                  opacity: heroDemoOpacity,
                }}
                className="pointer-events-auto whitespace-nowrap rounded-full border border-[#f5f4f7]/14 px-5 py-3 text-xs font-semibold uppercase tracking-[0.09em] text-[#f5f4f7] transition-colors duration-200 hover:border-[#e7bd64]/50 hover:text-[#f7e6c4] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7bd64]"
              >
                EXPLORE PROJECTS
              </button>
            </div>
          </div>
        </div>

        {/* MOMENT 2: SECTION B — PLATFORM (left 71u, centre + 66u) */}
        <div
          ref={secBBoxRef}
          style={{ opacity: 0 }}
          className="fixed inset-0 z-10 pointer-events-none flex items-end min-[821px]:items-center"
        >
          <div className="w-full px-[22px] pb-[12vh] min-[821px]:pb-0 min-[821px]:px-0 min-[821px]:ml-[calc(71*var(--u))] min-[821px]:mt-[calc(66*var(--u))] max-w-[520px]">
            <div className="flex items-center gap-2.5 text-[11px] font-medium uppercase tracking-[0.24em] text-[#e7bd64]">
              <EyebrowRing />
              <ScrambleText
                text="WHAT WE DO"
                elapsed={secBElapsed}
                reducedMotion={reducedMotion}
              />
            </div>

            <h2 className="mt-3.5 text-[clamp(1.85rem,4vw,calc(38*var(--u)))] font-normal leading-[1.1] tracking-[-0.022em] text-[#f5f4f7]">
              <span className="block">
                <ScrambleText
                  text="One Ecosystem."
                  elapsed={secBElapsed}
                  delay={0.05}
                  reducedMotion={reducedMotion}
                />
              </span>
              <span className="block">
                <ScrambleText
                  text="Endless Technical Reach."
                  elapsed={secBElapsed}
                  delay={0.27}
                  reducedMotion={reducedMotion}
                />
              </span>
            </h2>

            <p
              style={{
                opacity: reducedMotion ? 1 : smoothstep(0.2, 0.55, secBElapsed),
              }}
              className="mt-4 max-w-[430px] text-sm sm:text-[calc(15*var(--u))] leading-[1.55] text-[rgba(245,244,247,0.62)]"
            >
              We unify decentralized mesh nodes, practical business ICT, and 14
              software platforms into a single architecture—so communities grow
              without limits.
            </p>
          </div>
        </div>

        {/* MOMENT 3: SECTION C — SOLUTION (centred, centre + 168u) */}
        <div
          ref={secCBoxRef}
          style={{ opacity: 0 }}
          className="fixed inset-0 z-10 pointer-events-none flex items-end justify-center min-[821px]:items-center"
        >
          <div className="w-full px-[22px] pb-[12vh] text-center min-[821px]:pb-0 min-[821px]:px-0 min-[821px]:mt-[calc(168*var(--u))] max-w-[680px]">
            <div className="flex items-center justify-center gap-2.5 text-[11px] font-medium uppercase tracking-[0.24em] text-[#e7bd64]">
              <EyebrowRing />
              <ScrambleText
                text="THE DUAL-TEAM SOLUTION"
                elapsed={secCElapsed}
                reducedMotion={reducedMotion}
              />
            </div>

            <h2 className="mt-3.5 text-[clamp(1.75rem,3.6vw,calc(34*var(--u)))] font-normal leading-[1.1] tracking-[-0.022em] text-[#f5f4f7]">
              <span className="block">
                <ScrambleText
                  text="The Future of AERION"
                  elapsed={secCElapsed}
                  delay={0.04}
                  reducedMotion={reducedMotion}
                />
              </span>
              <span className="block">
                <ScrambleText
                  text="Starts Here"
                  elapsed={secCElapsed}
                  delay={0.27}
                  reducedMotion={reducedMotion}
                />
              </span>
            </h2>
          </div>
        </div>

        {/* MOMENT 4: RISING DASHBOARD OUT OF THE IRIS */}
        <div
          ref={dashBoxRef}
          style={{
            opacity: 0,
            transformOrigin: 'top center',
          }}
          className="fixed inset-x-0 bottom-4 min-[821px]:inset-0 z-20 flex items-end min-[821px]:items-center justify-center px-3 sm:px-6 pointer-events-none"
        >
          <AerionDashboardCard
            activeTab={dashboardTab}
            onChangeTab={setDashboardTab}
            githubUser={authStatus.user}
            onChooseTeam={handleChooseTeam}
            onOpenPortal={() => setPortalOpen(true)}
          />
        </div>

        {/* Subtle bottom-right chapter indicator & quick jump */}
        <div className="fixed bottom-4 right-4 z-30 hidden sm:flex items-center gap-1 rounded-full border border-[#f5f4f7]/12 bg-[#151210]/88 p-1">
          {(
            [
              { id: 'vision', label: '01' },
              { id: 'platform', label: '02' },
              { id: 'solution', label: '03' },
              { id: 'dashboard', label: '04 Dashboard' },
            ] as const
          ).map((step) => {
            const active = activeBeat === step.id;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => handleJumpToBeat(step.id)}
                className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-mono transition-colors ${
                  active
                    ? 'bg-[#e7bd64] text-[#151210] font-semibold'
                    : 'text-[#f5f4f7]/60 hover:text-[#f7e6c4]'
                }`}
              >
                {step.label}
              </button>
            );
          })}
        </div>
      </div>

      <ApplicationPortal
        isOpen={portalOpen}
        selectedTeam={selectedTeam}
        authStatus={authStatus}
        onSelectTeam={(team) => {
          setSelectedTeam(team);
          try {
            window.localStorage.setItem('aerion_selected_team', team);
          } catch {
            // Ignore storage restrictions
          }
        }}
        onUserSelected={(user: GitHubPublicUser | null) => {
          setAuthStatus((prev) => ({
            ...prev,
            connected: Boolean(user),
            authMethod: user ? 'public_lookup' : null,
            isAdmin: false,
            user,
          }));
        }}
        onClose={() => setPortalOpen(false)}
        onAuthUpdated={refreshAuthStatus}
      />
    </div>
  );
}

export default App;
