import { useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Layers,
  LayoutDashboard,
  Music2,
  Shield,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import {
  AERION_MEMBERS,
  AERION_PROJECTS,
  ONEBEAT_DEVELOPERS,
  ONEBEAT_ORIGIN_STORY,
  PEOPLE_TO_THANK,
  TEAM_SPECS,
  WHAT_WE_DO_ITEMS,
  type AerionProject,
} from '../data/aerionData';
import { ParticleField } from './ParticleField';
import type { DashboardTab } from './TopNav';
import type { GitHubPublicUser } from './ApplicationPortal';

interface AerionDashboardCardProps {
  activeTab: DashboardTab;
  onChangeTab: (tab: DashboardTab) => void;
  githubUser: GitHubPublicUser | null;
  onChooseTeam: (team: 'RED' | 'BLUE') => void;
  onOpenPortal: () => void;
}

type ProjectFilter = 'All' | AerionProject['category'];

const PILLAR_BARS = [
  { label: 'Apr 12 · Mesh', pct: 86, count: '4 Nodes' },
  { label: 'Apr 13 · Platforms', pct: 58, count: '5 Apps' },
  { label: 'Apr 14 · AI Core', pct: 36, count: '5 Labs' },
  { label: 'Apr 15 · OneBeat', pct: 24, count: '8 Devs' },
  { label: 'Apr 17 · Telecom', pct: 14, count: '2 Teams' },
];

export function AerionDashboardCard({
  activeTab,
  onChangeTab,
  githubUser,
  onChooseTeam,
  onOpenPortal,
}: AerionDashboardCardProps) {
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>('All');

  const filteredProjects =
    projectFilter === 'All'
      ? AERION_PROJECTS
      : AERION_PROJECTS.filter((p) => p.category === projectFilter);

  const sidebarItems: Array<{
    id: DashboardTab;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'what-we-do', label: 'What We Do', icon: Zap },
    { id: 'projects', label: 'Projects (14)', icon: Layers },
    { id: 'members', label: 'Members (9)', icon: Users },
    { id: 'onebeat', label: 'OneBeat & Thanks', icon: Music2 },
    { id: 'teams', label: 'Join Teams', icon: Shield },
  ];

  return (
    <div
      style={{
        width: 'min(100%, calc(1262 * var(--u)))',
        borderRadius: 'calc(16 * var(--u))',
      }}
      className="mx-auto border border-[#e7bd64]/18 bg-[#151210] text-[#f5f4f7] shadow-[0_32px_100px_rgba(0,0,0,0.88)] overflow-hidden"
    >
      <div className="flex flex-col min-[821px]:flex-row min-h-[540px]">
        {/* Left Sidebar (hidden on narrow <= 820px per brief, mobile tabs shown inline instead) */}
        <aside className="hidden min-[821px]:flex w-[224px] shrink-0 flex-col justify-between border-r border-[#f5f4f7]/8 bg-[#110e0c] p-5">
          <div>
            <div className="flex items-center gap-2.5 px-2 pb-5 border-b border-[#f5f4f7]/8">
              <img
                src="/media/logo.png"
                alt="AERION Foundation"
                className="h-6 w-6 rounded-sm object-contain"
              />
              <div>
                <p className="text-sm font-medium text-[#f5f4f7] tracking-tight">
                  AERION Foundation
                </p>
                <p className="text-[11px] text-[#f5f4f7]/50">Uganda · Since 2023</p>
              </div>
            </div>

            <nav aria-label="Dashboard sections" className="mt-4 space-y-1">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangeTab(item.id)}
                    style={
                      active
                        ? {
                            background: 'linear-gradient(135deg, #f4d898, #c8913f)',
                            color: '#151210',
                          }
                        : undefined
                    }
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'font-semibold shadow-sm'
                        : 'text-[#f5f4f7]/68 hover:bg-[#f5f4f7]/6 hover:text-[#f5f4f7]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Selected Public GitHub User Footer Status */}
          <div className="mt-6 rounded-lg border border-[#f5f4f7]/8 bg-[#1b1714] p-3">
            {githubUser ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={githubUser.avatarUrl}
                    alt={githubUser.login}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 shrink-0 rounded-full border border-[#e7bd64]/40 object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#f7e6c4]">
                      @{githubUser.login}
                    </p>
                    <p className="text-[10px] text-[#f5f4f7]/55">Profile ready</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenPortal}
                  className="text-[11px] font-medium text-[#e7bd64] hover:underline shrink-0"
                >
                  Apply
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenPortal}
                className="flex w-full items-center justify-between text-xs font-medium text-[#f7e6c4] hover:text-white"
              >
                <span>GitHub Portal</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#e7bd64]" />
              </button>
            )}
          </div>
        </aside>

        {/* Main Content Surface */}
        <div className="flex-1 p-5 sm:p-6 lg:p-7 overflow-y-auto max-h-[76vh]">
          {/* Mobile / Tablet compact tab bar when sidebar hidden */}
          <div className="mb-5 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar min-[821px]:hidden">
            {sidebarItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeTab(item.id)}
                  style={
                    active
                      ? {
                          background: 'linear-gradient(135deg, #f4d898, #c8913f)',
                          color: '#151210',
                        }
                      : undefined
                  }
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
                    active
                      ? 'font-semibold'
                      : 'border border-[#f5f4f7]/12 bg-[#1c1815] text-[#f5f4f7]/75'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Top KPI Row (4 columns desktop/tablet, 2 mobile) + Status text chips hidden <=820px */}
              <div className="grid grid-cols-2 min-[600px]:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[#f5f4f7]/8 bg-[#1b1714] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-[0.08em] text-[#f5f4f7]/55">
                      Projects Built
                    </span>
                    <span className="hidden min-[821px]:inline text-[11px] font-mono text-[#e7bd64]">
                      97%
                    </span>
                  </div>
                  <p className="mt-2 text-2xl font-normal tracking-tight text-[#f7e6c4] tabular-nums">
                    {AERION_PROJECTS.length} Builds
                  </p>
                </div>

                <div className="rounded-xl border border-[#f5f4f7]/8 bg-[#1b1714] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-[0.08em] text-[#f5f4f7]/55">
                      Core Leaders
                    </span>
                    <span className="hidden min-[821px]:inline text-[11px] text-[#f5f4f7]/60">
                      Operations
                    </span>
                  </div>
                  <p className="mt-2 text-2xl font-normal tracking-tight text-[#f5f4f7] tabular-nums">
                    {AERION_MEMBERS.length} Members
                  </p>
                </div>

                <div className="rounded-xl border border-[#f5f4f7]/8 bg-[#1b1714] p-4">
                  <span className="text-[11px] uppercase tracking-[0.08em] text-[#f5f4f7]/55">
                    OneBeat Devs
                  </span>
                  <p className="mt-2 text-2xl font-normal tracking-tight text-[#f5f4f7] tabular-nums">
                    {ONEBEAT_DEVELOPERS.length} Builders
                  </p>
                </div>

                <div className="rounded-xl border border-[#f5f4f7]/8 bg-[#1b1714] p-4">
                  <span className="text-[11px] uppercase tracking-[0.08em] text-[#f5f4f7]/55">
                    Contributors
                  </span>
                  <p className="mt-2 text-2xl font-normal tracking-tight text-[#f7e6c4] tabular-nums">
                    {PEOPLE_TO_THANK.length} Allies
                  </p>
                </div>
              </div>

              {/* Action Bar (Upcoming Intake / Team Portal) */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e7bd64]/28 bg-[#1f1914] px-5 py-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.12em] text-[#e7bd64]">
                    Dual-Team Membership Intake
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <span className="text-xl font-normal text-[#f7e6c4]">
                      Team Blue &amp; Team Red Open
                    </span>
                    <span className="text-xs text-[#f5f4f7]/60">
                      Search your GitHub username &amp; submit application
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onChooseTeam('BLUE')}
                    className="rounded-lg border border-blue-400/35 bg-blue-950/60 px-3.5 py-2 text-xs font-medium text-blue-200 transition-colors hover:bg-blue-700 hover:text-white"
                  >
                    Join Blue
                  </button>
                  <button
                    type="button"
                    onClick={() => onChooseTeam('RED')}
                    className="rounded-lg border border-red-400/35 bg-red-950/60 px-3.5 py-2 text-xs font-medium text-red-200 transition-colors hover:bg-red-700 hover:text-white"
                  >
                    Join Red
                  </button>
                  <button
                    type="button"
                    onClick={onOpenPortal}
                    style={{
                      background: 'linear-gradient(135deg, #f4d898, #c8913f)',
                      color: '#151210',
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
                  >
                    <span>Request Portal</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Middle Split: 5 Descending Gold 3D Bars + Highlight Story */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="rounded-xl border border-[#f5f4f7]/8 bg-[#1b1714] p-5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-medium text-[#f5f4f7]">
                      System Output &amp; Ecosystem Activity
                    </h3>
                    <button
                      type="button"
                      onClick={() => onChangeTab('projects')}
                      className="text-xs text-[#e7bd64] hover:underline"
                    >
                      All 14 Projects →
                    </button>
                  </div>

                  {/* 5 descending gold 3D bars (86 / 58 / 36 / 24 / 14 %) */}
                  <div className="mt-5 grid grid-cols-5 items-end gap-3 h-[170px] pt-4 border-b border-[#f5f4f7]/10 pb-2">
                    {PILLAR_BARS.map((bar) => (
                      <div
                        key={bar.label}
                        className="flex h-full flex-col items-center justify-end gap-2"
                      >
                        <span className="font-mono text-[10px] text-[#f7e6c4] tabular-nums">
                          {bar.pct}%
                        </span>
                        <div
                          style={{
                            height: `${bar.pct}%`,
                            background:
                              'linear-gradient(180deg, #f7e6c4 0%, #e7bd64 42%, #8e5926 100%)',
                            boxShadow:
                              'inset 1px 1px 0 rgba(255,255,255,0.45), 0 6px 20px rgba(231,189,100,0.16)',
                          }}
                          className="w-full max-w-[44px] rounded-t-md"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 grid grid-cols-5 gap-3 text-center">
                    {PILLAR_BARS.map((bar) => (
                      <span
                        key={bar.label}
                        className="truncate text-[10px] text-[#f5f4f7]/55"
                      >
                        {bar.label.split(' · ')[1]}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Right: OneBeat Highlight & Architecture Note */}
                <div className="flex flex-col justify-between rounded-xl border border-[#f5f4f7]/8 bg-[#1b1714] p-5 lg:col-span-5">
                  <div>
                    <h3 className="text-base font-medium text-[#f5f4f7]">
                      Highlight Spotlight · OneBeat
                    </h3>
                    <div className="mt-4 space-y-3">
                      <button
                        type="button"
                        onClick={() => onChangeTab('onebeat')}
                        className="block w-full rounded-lg border border-[#f5f4f7]/8 bg-[#151210] p-3.5 text-left transition-colors hover:border-[#e7bd64]/35"
                      >
                        <p className="text-xs font-medium text-[#e7bd64]">
                          Origin Story · Naalya SS
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[#f5f4f7]/75">
                          {ONEBEAT_ORIGIN_STORY}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => onChangeTab('what-we-do')}
                        className="block w-full rounded-lg border border-[#f5f4f7]/8 bg-[#151210] p-3.5 text-left transition-colors hover:border-[#e7bd64]/35"
                      >
                        <p className="text-xs font-medium text-[#f7e6c4]">
                          Low-Latency LTE &amp; Mesh
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[#f5f4f7]/70">
                          Offline messaging across Base Station Nodes &amp; CubeSat relay.
                        </p>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom 4 Feature / Opportunity Tiles (2 cols mobile, 4 cols tablet/desktop) */}
              <div>
                <p className="mb-2.5 text-xs font-medium uppercase tracking-[0.12em] text-[#f5f4f7]/55">
                  Ecosystem Nodes &amp; Divisions
                </p>
                <div className="grid grid-cols-2 min-[600px]:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => onChangeTab('projects')}
                    className="rounded-xl border border-[#f5f4f7]/8 bg-[#1b1714] p-4 text-left transition-colors hover:border-[#e7bd64]/45"
                  >
                    <p className="text-xs text-[#f5f4f7]/55">Messaging &amp; Mesh</p>
                    <p className="mt-1 text-sm font-medium text-[#f5f4f7]">
                      MACMAS Node
                    </p>
                    <p className="mt-2 font-mono text-xs text-[#e7bd64]">Offline Ready</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeTab('onebeat')}
                    className="rounded-xl border border-[#f5f4f7]/8 bg-[#1b1714] p-4 text-left transition-colors hover:border-[#e7bd64]/45"
                  >
                    <p className="text-xs text-[#f5f4f7]/55">Music Platform</p>
                    <p className="mt-1 text-sm font-medium text-[#f5f4f7]">OneBeat</p>
                    <p className="mt-2 font-mono text-xs text-[#e7bd64]">
                      RychBIO × AERION
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChooseTeam('BLUE')}
                    className="rounded-xl border border-blue-500/25 bg-[#111622] p-4 text-left transition-colors hover:border-blue-400"
                  >
                    <p className="text-xs text-blue-300/80">Operations</p>
                    <p className="mt-1 text-sm font-medium text-[#f5f4f7]">Team Blue</p>
                    <p className="mt-2 font-mono text-xs text-blue-300">Apply Blue →</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChooseTeam('RED')}
                    className="rounded-xl border border-red-500/25 bg-[#1f1214] p-4 text-left transition-colors hover:border-red-400"
                  >
                    <p className="text-xs text-red-300/80">Engineering</p>
                    <p className="mt-1 text-sm font-medium text-[#f5f4f7]">Team Red</p>
                    <p className="mt-2 font-mono text-xs text-red-300">Apply Red →</p>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'what-we-do' && (
            <div className="space-y-5">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-[#e7bd64]">
                  Mission &amp; Architecture
                </p>
                <h3 className="mt-1 text-2xl font-normal text-[#f5f4f7]">What We Do</h3>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {WHAT_WE_DO_ITEMS.map((item) => (
                  <div
                    key={item.number}
                    className="rounded-xl border border-[#f5f4f7]/10 bg-[#1b1714] p-5"
                  >
                    <p className="font-mono text-xs text-[#e7bd64]">{item.number}</p>
                    <h4 className="mt-2 text-lg font-normal text-[#f5f4f7]">
                      {item.title}
                    </h4>
                    <p className="mt-2 text-xs leading-relaxed text-[#f5f4f7]/72">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'projects' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-[#e7bd64]">
                    Ecosystem Portfolio
                  </p>
                  <h3 className="mt-1 text-2xl font-normal text-[#f5f4f7]">
                    Projects Created ({filteredProjects.length})
                  </h3>
                </div>
                <div className="flex flex-wrap gap-1 rounded-lg border border-[#f5f4f7]/10 bg-[#100d0b] p-1">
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
                      onClick={() => setProjectFilter(cat)}
                      className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium ${
                        projectFilter === cat
                          ? 'bg-[#e7bd64] text-[#151210]'
                          : 'text-[#f5f4f7]/65 hover:text-[#f5f4f7]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProjects.map((project) => (
                  <div
                    key={project.name}
                    className={`rounded-xl border p-4 ${
                      project.highlight
                        ? 'border-[#e7bd64]/45 bg-[#201912]'
                        : 'border-[#f5f4f7]/10 bg-[#1b1714]'
                    }`}
                  >
                    <p className="text-[11px] text-[#e7bd64]/85">
                      {project.category}
                      {project.highlight ? ' · Highlight' : ''}
                    </p>
                    <h4 className="mt-1.5 text-lg font-normal text-[#f5f4f7]">
                      {project.name}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#f5f4f7]/70">
                      {project.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'members' && (
            <div className="space-y-5">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-[#e7bd64]">
                  Leadership &amp; Engineering Core
                </p>
                <h3 className="mt-1 text-2xl font-normal text-[#f5f4f7]">
                  Members ({AERION_MEMBERS.length})
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {AERION_MEMBERS.map((member) => (
                  <div
                    key={member.name}
                    className="rounded-xl border border-[#f5f4f7]/10 bg-[#1b1714] p-4"
                  >
                    <h4 className="text-lg font-normal text-[#f5f4f7]">
                      {member.name}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#f5f4f7]/70">
                      {member.role}
                    </p>
                    {member.division && (
                      <p className="mt-1.5 text-xs text-[#e7bd64]">
                        {member.division}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'onebeat' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-[#e7bd64]/25 bg-[#1b1714] p-5">
                <p className="text-xs uppercase tracking-[0.14em] text-[#e7bd64]">
                  Highlight Project · Music Platform
                </p>
                <h3 className="mt-1 text-2xl font-normal text-[#f5f4f7]">
                  OneBeat × RychBIO Tech
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#f5f4f7]/80">
                  {ONEBEAT_ORIGIN_STORY}
                </p>
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {ONEBEAT_DEVELOPERS.map((dev, idx) => (
                    <div
                      key={dev}
                      className="flex items-center gap-2 rounded-md border border-[#f5f4f7]/10 bg-[#151210] px-3 py-2 text-xs text-[#f5f4f7]"
                    >
                      <span className="font-mono text-[#e7bd64]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate">{dev}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs uppercase tracking-[0.14em] text-[#f5f4f7]/55">
                  People to Thank ({PEOPLE_TO_THANK.length})
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PEOPLE_TO_THANK.map((handle) => (
                    <a
                      key={handle}
                      href={`https://x.com/${handle}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-md border border-[#f5f4f7]/10 bg-[#1b1714] px-3 py-2 text-xs font-mono text-[#f5f4f7]/80 hover:border-[#e7bd64]/45 hover:text-[#f7e6c4]"
                    >
                      <span className="truncate">@{handle}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'teams' && (
            <div className="space-y-5">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-[#e7bd64]">
                  Dual-Team Architecture
                </p>
                <h3 className="mt-1 text-2xl font-normal text-[#f5f4f7]">
                  Which Team Will You Join Today?
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Team Red with live particle field */}
                <div className="relative overflow-hidden rounded-xl border border-red-500/35 bg-[#120609] p-6">
                  <ParticleField variant="red" />
                  <div className="relative z-10">
                    <div className="flex items-center gap-2 text-xs font-medium text-red-300">
                      <Sparkles className="h-4 w-4" />
                      <span>{TEAM_SPECS.RED.focus}</span>
                    </div>
                    <h4 className="mt-2 text-2xl font-normal text-white">
                      {TEAM_SPECS.RED.title}
                    </h4>
                    <p className="mt-2 text-xs leading-relaxed text-white/75">
                      {TEAM_SPECS.RED.summary}
                    </p>
                    <ul className="mt-4 space-y-1 text-xs text-white/85">
                      {TEAM_SPECS.RED.departments.map((d) => (
                        <li key={d}>· {d}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => onChooseTeam('RED')}
                      className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#f5efe2] px-5 py-2 text-xs font-semibold text-[#151510] hover:bg-white"
                    >
                      <span>JOIN RED</span>
                      <span>→</span>
                    </button>
                  </div>
                </div>

                {/* Team Blue with live particle field */}
                <div className="relative overflow-hidden rounded-xl border border-blue-500/35 bg-[#060c18] p-6">
                  <ParticleField variant="blue" />
                  <div className="relative z-10">
                    <div className="flex items-center gap-2 text-xs font-medium text-blue-300">
                      <Shield className="h-4 w-4" />
                      <span>{TEAM_SPECS.BLUE.focus}</span>
                    </div>
                    <h4 className="mt-2 text-2xl font-normal text-white">
                      {TEAM_SPECS.BLUE.title}
                    </h4>
                    <p className="mt-2 text-xs leading-relaxed text-white/75">
                      {TEAM_SPECS.BLUE.summary}
                    </p>
                    <ul className="mt-4 space-y-1 text-xs text-white/85">
                      {TEAM_SPECS.BLUE.departments.map((d) => (
                        <li key={d}>· {d}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => onChooseTeam('BLUE')}
                      className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#f5efe2] px-5 py-2 text-xs font-semibold text-[#151510] hover:bg-white"
                    >
                      <span>JOIN BLUE</span>
                      <span>→</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
