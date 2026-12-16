import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Music2, Shield, Sparkles } from 'lucide-react';
import {
  AERION_MEMBERS,
  AERION_PROJECTS,
  CLICK_PATH_MILESTONES,
  ONEBEAT_DEVELOPERS,
  ONEBEAT_ORIGIN_STORY,
  PEOPLE_TO_THANK,
  TEAM_SPECS,
  WHAT_WE_DO_ITEMS,
  type AerionProject,
} from './data/aerionData';
import { TopNav } from './components/TopNav';
import { ClickPathRail } from './components/ClickPathRail';
import { HyperbloomBackdrop } from './components/HyperbloomBackdrop';
import { ParticleField } from './components/ParticleField';
import { StickyDeckLayer } from './components/StickyDeckLayer';
import {
  ApplicationPortal,
  type GitHubAuthStatus,
} from './components/ApplicationPortal';

const INITIAL_AUTH: GitHubAuthStatus = {
  connected: false,
  configured: false,
  isAdmin: false,
  adminRepo: 'nastylex/AERION',
  issueAutomationEnabled: false,
  user: null,
};

type ProjectFilter = 'All' | AerionProject['category'];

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

export function App() {
  const [activeSection, setActiveSection] = useState<string>('vision');
  const [visitedSections, setVisitedSections] = useState<string[]>(['vision']);
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>('All');
  const [selectedTeam, setSelectedTeam] = useState<'RED' | 'BLUE'>(readSavedTeam);
  const [portalOpen, setPortalOpen] = useState(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('join');
      return param === 'RED' || param === 'BLUE';
    } catch {
      return false;
    }
  });
  const [authStatus, setAuthStatus] = useState<GitHubAuthStatus>(INITIAL_AUTH);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as GitHubAuthStatus;
        setAuthStatus(data);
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

  useEffect(() => {
    const updateActiveFromScroll = () => {
      const triggerY = window.scrollY + window.innerHeight * 0.42;
      let current = CLICK_PATH_MILESTONES[0].id;

      for (const milestone of CLICK_PATH_MILESTONES) {
        const anchor = document.getElementById(milestone.id);
        if (!anchor) continue;
        const absTop = anchor.getBoundingClientRect().top + window.scrollY;
        if (absTop <= triggerY) {
          current = milestone.id;
        }
      }

      setActiveSection(current);
      setVisitedSections((prev) =>
        prev.includes(current) ? prev : [...prev, current],
      );
    };

    updateActiveFromScroll();
    window.addEventListener('scroll', updateActiveFromScroll, { passive: true });
    window.addEventListener('resize', updateActiveFromScroll);
    return () => {
      window.removeEventListener('scroll', updateActiveFromScroll);
      window.removeEventListener('resize', updateActiveFromScroll);
    };
  }, []);

  const handleSelectSection = (id: string) => {
    setActiveSection(id);
    setVisitedSections((prev) => (prev.includes(id) ? prev : [...prev, id]));
    const anchor = document.getElementById(id);
    if (!anchor) return;

    const headerOffset = window.innerWidth < 1280 ? 98 : 57;
    const targetY = Math.max(
      0,
      anchor.getBoundingClientRect().top + window.scrollY - headerOffset,
    );
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    window.scrollTo({
      top: targetY,
      behavior: prefersReduced ? 'auto' : 'smooth',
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

  const filteredProjects =
    projectFilter === 'All'
      ? AERION_PROJECTS
      : AERION_PROJECTS.filter((p) => p.category === projectFilter);

  return (
    <div className="min-h-screen bg-[#07080d] text-slate-100">
      <TopNav
        githubUser={authStatus.user}
        onNavigate={handleSelectSection}
        onSelectJoin={() => handleSelectSection('join')}
        onOpenPortal={() => setPortalOpen(true)}
      />

      {/* Compact mobile click-path progress bar (< 15% mobile height) */}
      <div className="sticky top-[57px] z-30 border-b border-white/10 bg-[#07080d]/90 backdrop-blur-md xl:hidden">
        <div className="flex items-center gap-1 overflow-x-auto px-4 py-2 no-scrollbar">
          {CLICK_PATH_MILESTONES.map((m) => {
            const isActive = activeSection === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSelectSection(m.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                {m.stepNumber}. {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <ClickPathRail
        activeId={activeSection}
        visitedIds={visitedSections}
        onSelectSection={handleSelectSection}
      />

      {/* Sticky Deck Stack: no overflow-hidden on <main> so sticky layers stack smoothly */}
      <main className="relative bg-[#07080d]">
        {/* 01. VISION & HERO */}
        <div id="vision" className="h-0 w-0" aria-hidden="true" />
        <StickyDeckLayer
          zIndex={10}
          className="relative flex items-center overflow-hidden border-b border-white/10"
        >
          <HyperbloomBackdrop
            imageSrc="/media/back-flight.jpeg"
            alt="AERION atmospheric supersonic horizon"
            objectPosition="center 35%"
            priority
          />

          <div className="relative z-10 mx-auto w-full max-w-5xl px-6 py-24 xl:pl-24">
            <div className="flex flex-col items-start gap-8">
              <div className="flex items-center gap-4">
                <img
                  src="/media/logo.png"
                  alt="AERION Foundation logo"
                  className="h-16 w-16 rounded-lg border border-white/15 bg-black p-2 object-contain shadow-lg"
                />
                <div className="text-sm font-medium text-slate-300">
                  AERION Foundation Uganda · Since 2023
                </div>
              </div>

              <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-white sm:text-6xl">
                Technology Reimagined
              </h1>

              <p className="max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
                Engineering imaginative software platforms, low-latency LTE services,
                and resilient mesh telecom infrastructure—built in Uganda for
                households, districts, and global-scale networks.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => handleSelectSection('join')}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-white px-6 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span>Join a Team</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSection('what-we-do')}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-white/25 bg-black/40 px-6 py-3 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span>Follow Click-Path</span>
                </button>
              </div>
            </div>
          </div>
        </StickyDeckLayer>

        {/* 02. WHAT WE DO */}
        <div id="what-we-do" className="h-0 w-0" aria-hidden="true" />
        <StickyDeckLayer
          zIndex={11}
          className="relative flex items-center overflow-hidden border-t border-white/15 py-20"
        >
          <HyperbloomBackdrop
            imageSrc="/media/back-horizon.jpeg"
            alt="AERION horizon vision backdrop"
            objectPosition="center center"
          />

          <div className="relative z-10 mx-auto w-full max-w-5xl px-6 xl:pl-24">
            <div className="max-w-2xl">
              <p className="text-xs font-medium tracking-wide text-blue-300">
                02. Mission & Architecture
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                What We Do
              </h2>
              <p className="mt-3 text-base text-slate-300">
                From decentralized offline messaging nodes to practical business ICT,
                every system is built for measurable everyday reach.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
              {WHAT_WE_DO_ITEMS.map((item) => (
                <div
                  key={item.number}
                  className="rounded-lg border border-white/15 bg-[#090b12]/90 p-6"
                >
                  <p className="font-mono text-xs text-blue-300 tabular-nums">
                    {item.number}
                  </p>
                  <h3 className="mt-3 text-lg font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </StickyDeckLayer>

        {/* 03. MEMBERS */}
        <div id="members" className="h-0 w-0" aria-hidden="true" />
        <StickyDeckLayer
          zIndex={12}
          className="relative flex items-center overflow-hidden border-t border-white/15 py-20"
        >
          <HyperbloomBackdrop
            imageSrc="/media/back-bloom.jpeg"
            alt="AERION leadership hyperbloom backdrop"
            objectPosition="center center"
          />

          <div className="relative z-10 mx-auto w-full max-w-5xl px-6 xl:pl-24">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium tracking-wide text-amber-300">
                  03. Leadership & Engineering Core
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Members
                </h2>
              </div>
              <p className="text-sm font-mono text-slate-300 tabular-nums">
                {AERION_MEMBERS.length} Core Members
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {AERION_MEMBERS.map((member) => (
                <div
                  key={member.name}
                  className="rounded-lg border border-white/15 bg-[#090b12]/90 p-5"
                >
                  <h3 className="text-base font-semibold text-white">
                    {member.name}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    {member.role}
                  </p>
                  {member.division && (
                    <p className="mt-1 text-xs text-blue-300">{member.division}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </StickyDeckLayer>

        {/* 04. PROJECTS CREATED */}
        <div id="projects" className="h-0 w-0" aria-hidden="true" />
        <StickyDeckLayer
          zIndex={13}
          className="relative flex items-center overflow-hidden border-t border-white/15 py-20"
        >
          <HyperbloomBackdrop
            imageSrc="/media/back-warp.jpeg"
            alt="AERION projects hyperbloom light warp"
            objectPosition="center center"
          />

          <div className="relative z-10 mx-auto w-full max-w-5xl px-6 xl:pl-24">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-xs font-medium tracking-wide text-blue-300">
                  04. Ecosystem Portfolio
                </p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Projects Created
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="Filter projects by category"
                className="flex flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-[#090b12]/92 p-1"
              >
                {(
                  [
                    'All',
                    'Messaging & Mesh',
                    'Platforms',
                    'Infrastructure & AI',
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={projectFilter === cat}
                    onClick={() => setProjectFilter(cat)}
                    className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      projectFilter === cat
                        ? 'bg-white text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProjects.map((project) => (
                <div
                  key={project.name}
                  className={`rounded-lg border p-5 ${
                    project.highlight
                      ? 'border-blue-400/50 bg-[#0d1324]/94'
                      : 'border-white/15 bg-[#090b12]/90'
                  }`}
                >
                  <div className="text-xs text-slate-400">
                    {project.category}
                    {project.highlight ? ' · Highlight Project' : ''}
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-white">
                    {project.name}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    {project.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </StickyDeckLayer>

        {/* 05. HIGHLIGHT PROJECT: ONEBEAT */}
        <div id="onebeat" className="h-0 w-0" aria-hidden="true" />
        <StickyDeckLayer
          zIndex={14}
          className="relative flex items-center overflow-hidden border-t border-white/15 py-20"
        >
          <HyperbloomBackdrop
            imageSrc="/media/back-neon.jpeg"
            alt="OneBeat hyperbloom motion streaks"
            objectPosition="center center"
          />

          <div className="relative z-10 mx-auto w-full max-w-5xl px-6 xl:pl-24">
            <div className="rounded-lg border border-white/15 bg-[#090b12]/92 p-8 sm:p-10">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
                <div>
                  <p className="text-xs font-medium tracking-wide text-blue-300">
                    05. Highlight Project · Music Platform
                  </p>
                  <h2 className="mt-2 flex items-center gap-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    <Music2 className="h-7 w-7 text-blue-400 shrink-0" />
                    <span>OneBeat</span>
                  </h2>
                </div>
                <span className="text-xs font-mono text-slate-300">
                  AERION Foundation × RychBIO Tech
                </span>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <h3 className="text-sm font-semibold text-white">
                    How OneBeat Was Created
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-200">
                    {ONEBEAT_ORIGIN_STORY}
                  </p>
                </div>

                <div className="lg:col-span-7">
                  <h3 className="text-sm font-semibold text-white">
                    OneBeat Developers
                  </h3>
                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {ONEBEAT_DEVELOPERS.map((dev, index) => (
                      <div
                        key={dev}
                        className="flex items-center gap-3 rounded-md border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-slate-100"
                      >
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span>{dev}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </StickyDeckLayer>

        {/* 06. PEOPLE TO THANK */}
        <div id="thanks" className="h-0 w-0" aria-hidden="true" />
        <StickyDeckLayer
          zIndex={15}
          className="relative flex items-center overflow-hidden border-t border-white/15 py-20"
        >
          <HyperbloomBackdrop
            imageSrc="/media/back-aura.jpeg"
            alt="AERION community gratitude hyperbloom backdrop"
            objectPosition="center 35%"
          />

          <div className="relative z-10 mx-auto w-full max-w-5xl px-6 xl:pl-24">
            <div className="max-w-2xl">
              <p className="text-xs font-medium tracking-wide text-blue-300">
                06. Community & Contributors
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                People to Thank
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                With gratitude to the builders, educators, and open-source contributors
                whose X advice and GitHub code assets inspired AERION Foundation.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {PEOPLE_TO_THANK.map((handle) => (
                <a
                  key={handle}
                  href={`https://x.com/${handle}`}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-center justify-between gap-2 rounded-md border border-white/15 bg-[#090b12]/90 px-3.5 py-2.5 text-xs font-mono text-slate-200 transition-colors hover:border-white/35 hover:bg-white/10 hover:text-white"
                >
                  <span className="truncate">@{handle}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 text-slate-500 transition-colors group-hover:text-white" />
                </a>
              ))}
            </div>
          </div>
        </StickyDeckLayer>

        {/* 07. DUAL-TEAM STRUCTURE (LIVE RED & BLUE PARTICLE MOVEMENTS) */}
        <div id="teams" className="h-0 w-0" aria-hidden="true" />
        <StickyDeckLayer
          zIndex={16}
          className="relative flex items-center overflow-hidden border-t border-white/15 bg-[#07080d] py-20"
        >
          <div className="mx-auto w-full max-w-5xl px-6 xl:pl-24">
            <div className="max-w-2xl">
              <p className="text-xs font-medium tracking-wide text-slate-400">
                07. Join Us · Dual-Team Architecture
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Two Specialized Divisions
              </h2>
              <p className="mt-3 text-base text-slate-300">
                AERION Foundation operates through a dual-team engineering and
                operations model.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* AERION TEAM RED WITH LIVE RED PARTICLE MOVEMENT */}
              <div className="relative overflow-hidden rounded-lg border border-red-500/35 bg-[#120609] p-8">
                <ParticleField variant="red" />
                <div className="relative z-10">
                  <div className="flex items-center gap-2 text-xs font-medium text-red-300">
                    <Sparkles className="h-4 w-4" />
                    <span>{TEAM_SPECS.RED.focus}</span>
                  </div>
                  <h3 className="mt-3 text-2xl font-bold text-white">
                    {TEAM_SPECS.RED.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-200">
                    {TEAM_SPECS.RED.summary}
                  </p>
                  <div className="mt-6 border-t border-red-500/20 pt-5">
                    <p className="text-xs font-medium text-red-200">
                      Feature Departments
                    </p>
                    <ul className="mt-3 space-y-2 text-sm text-slate-100">
                      {TEAM_SPECS.RED.departments.map((dept) => (
                        <li key={dept} className="flex items-center gap-2">
                          <span className="text-red-400">·</span>
                          <span>{dept}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* AERION TEAM BLUE WITH LIVE BLUE PARTICLE MOVEMENT */}
              <div className="relative overflow-hidden rounded-lg border border-blue-500/35 bg-[#060c18] p-8">
                <ParticleField variant="blue" />
                <div className="relative z-10">
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-300">
                    <Shield className="h-4 w-4" />
                    <span>{TEAM_SPECS.BLUE.focus}</span>
                  </div>
                  <h3 className="mt-3 text-2xl font-bold text-white">
                    {TEAM_SPECS.BLUE.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-200">
                    {TEAM_SPECS.BLUE.summary}
                  </p>
                  <div className="mt-6 border-t border-blue-500/20 pt-5">
                    <p className="text-xs font-medium text-blue-200">
                      Feature Departments
                    </p>
                    <ul className="mt-3 space-y-2 text-sm text-slate-100">
                      {TEAM_SPECS.BLUE.departments.map((dept) => (
                        <li key={dept} className="flex items-center gap-2">
                          <span className="text-blue-400">·</span>
                          <span>{dept}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </StickyDeckLayer>

        {/* 08. JOIN A TEAM — SOLID SPLIT: LEFT BLUE / RIGHT RED */}
        <div id="join" className="h-0 w-0" aria-hidden="true" />
        <StickyDeckLayer
          zIndex={17}
          className="relative flex flex-col justify-between border-t border-white/15 bg-[#07080d]"
        >
          <div>
            <div className="border-b border-white/10 bg-[#07080d] py-14 text-center px-6">
              <p className="text-xs font-medium tracking-wide text-slate-400">
                08. Membership Intake
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Which Team Will You Join Today?
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm text-slate-300">
                Select your division below, sign in with GitHub, and submit your
                application directly for review.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2">
              {/* LEFT: TEAM BLUE — SOLID COLOR */}
              <div className="flex flex-col justify-between bg-[#1D4ED8] px-8 py-20 text-white sm:px-14 lg:py-28">
                <div className="max-w-md">
                  <p className="text-xs font-medium tracking-wide text-blue-100">
                    Left Division · Operations & Strategy
                  </p>
                  <h3 className="mt-3 text-4xl font-bold tracking-tight">
                    Team Blue
                  </h3>
                  <p className="mt-4 text-base leading-relaxed text-blue-50">
                    Operations, intelligence, research, technology strategy, and
                    communications powering AERION’s organizational growth.
                  </p>
                </div>
                <div className="mt-10">
                  <button
                    type="button"
                    onClick={() => handleChooseTeam('BLUE')}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-white px-7 py-3.5 text-sm font-bold tracking-wide text-[#1E3A8A] transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <span>JOIN BLUE</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* RIGHT: TEAM RED — SOLID COLOR */}
              <div className="flex flex-col justify-between bg-[#DC2626] px-8 py-20 text-white sm:px-14 lg:py-28">
                <div className="max-w-md">
                  <p className="text-xs font-medium tracking-wide text-red-100">
                    Right Division · Engineering & Innovation
                  </p>
                  <h3 className="mt-3 text-4xl font-bold tracking-tight">
                    Team Red
                  </h3>
                  <p className="mt-4 text-base leading-relaxed text-red-50">
                    Software development, systems engineering, cybersecurity, and mesh
                    network engineering building AERION’s core products.
                  </p>
                </div>
                <div className="mt-10">
                  <button
                    type="button"
                    onClick={() => handleChooseTeam('RED')}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-white px-7 py-3.5 text-sm font-bold tracking-wide text-[#991B1B] transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <span>JOIN RED</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <footer className="border-t border-white/10 bg-[#07080d] px-6 py-10">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 text-xs text-slate-400 xl:pl-16">
              <div className="flex items-center gap-3">
                <img
                  src="/media/logo.png"
                  alt="AERION Foundation"
                  className="h-5 w-5 rounded-sm object-contain"
                />
                <span className="font-medium text-slate-200">
                  AERION Foundation Uganda
                </span>
                <span>·</span>
                <span>Since 2023</span>
              </div>
              <div className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => handleSelectSection('vision')}
                  className="hover:text-white"
                >
                  Vision
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSection('projects')}
                  className="hover:text-white"
                >
                  Projects
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectSection('onebeat')}
                  className="hover:text-white"
                >
                  OneBeat
                </button>
                <button
                  type="button"
                  onClick={() => setPortalOpen(true)}
                  className="hover:text-white"
                >
                  Application Portal
                </button>
              </div>
            </div>
          </footer>
        </StickyDeckLayer>
      </main>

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
        onClose={() => setPortalOpen(false)}
        onAuthUpdated={refreshAuthStatus}
      />
    </div>
  );
}

export default App;
