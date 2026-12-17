import { ArrowDown, ArrowUpRight, ArrowLeft, ArrowRight, Menu, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { DashboardTab } from './components/TopNav';
import { AERION_PROJECTS, TEAM_SPECS } from './data/aerionData';
import { AerionDashboardCard } from './components/AerionDashboardCard';
import {
  ApplicationPortal,
  type GitHubAuthStatus,
  type GitHubPublicUser,
} from './components/ApplicationPortal';

const art = ['aura', 'flight', 'horizon', 'warp', 'neon', 'bloom'];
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

  const [projectIndex, setProjectIndex] = useState(0);
  const [menu, setMenu] = useState(false);
  const project = AERION_PROJECTS[projectIndex];

  function dashboard(tab: DashboardTab) {
    setDashboardTab(tab);
    document.getElementById('dashboard')?.scrollIntoView();
  }

  function selectTeam(team: 'RED' | 'BLUE') {
    setSelectedTeam(team);
    try {
      window.localStorage.setItem('aerion_selected_team', team);
    } catch {
      // The current selection still works with storage disabled.
    }
  }

  function join(team: 'RED' | 'BLUE') {
    selectTeam(team);
    setPortalOpen(true);
  }

  return (
    <div className="orbital">
      <header>
        <a className="brand" href="#home"><img src="/media/logo.png" alt="" /> AERION</a>
        <nav className={menu ? 'expanded' : ''} onClick={() => setMenu(false)}>
          <a href="#mission">Mission</a>
          <a href="#projects">Projects</a>
          <a href="#onebeat">OneBeat</a>
          <a href="#teams">Teams</a>
          <a href="#dashboard">Dashboard</a>
        </nav>
        <button className="pill" onClick={() => setPortalOpen(true)}>
          {authStatus.user ? '@' + authStatus.user.login : 'Join a team'} <ArrowUpRight size={17}/>
        </button>
        <button className="toggle" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(!menu)}>
          {menu ? <X/> : <Menu/>}
        </button>
      </header>
      <main>
        <section id="home">
          <div className="planet" aria-hidden="true">
            {/* Projected from the Three.js example textures earth_atmos_2048 and earth_lights_2048. */}
            <picture>
              <source media="(max-aspect-ratio: 1/1)" srcSet="/media/orbit-mobile.webp"/>
              <img src="/media/orbit.webp" alt="" fetchPriority="high"/>
            </picture>
            <svg viewBox="0 0 2400 1500">
              {[[281,1260],[590,1120],[881,1043],[1220,872],[1510,1035],[1750,1190],[2110,1310]].map(([x,y], index) => {
                const path = `M1200 1226 Q${(x+1200)/2} ${630 + index%3*112} ${x} ${y}`;
                return <g key={x}>
                  <path d={path} stroke="#78caff" strokeWidth="1.7" opacity=".62" fill="none"/>
                  <path d={path} className="packet" pathLength="100" style={{animationDelay: -index*.81+'s'}}/>
                  <circle cx={x} cy={y} r="6" fill="white"/>
                  <circle cx={x} cy={y} r="14" stroke="#87cfff" fill="none"/>
                </g>;
              })}
              <circle cx="1200" cy="1226" r="10" fill="white"/>
              <circle className="pulse" cx="1200" cy="1226" r="22" stroke="#8edfff" strokeWidth="4" fill="none"/>
            </svg>
            <small>Kampala, Uganda</small>
          </div>
          <div className="title">
            <small>Technology Foundation</small>
            <h1>AERION</h1>
            <p>Building connected systems from Uganda to the world.</p>
          </div>
          <a className="explore" href="#mission"><ArrowDown size={17}/> Scroll to explore</a>
          <small className="coordinates">0.3476° N &nbsp; 32.5825° E</small>
        </section>
        <section id="mission">
          <small>Our mission</small>
          <h2>Keeping communities connected.</h2>
          <p>We build software, low-latency LTE networks and offline mesh systems so people can stay in touch when internet access is limited.</p>
          <button className="pill" onClick={() => dashboard('what-we-do')}>What we do <ArrowDown size={16}/></button>
        </section>
        <section id="projects">
          <img key={project.name} loading="lazy" alt="" src={`/media/back-${art[projectIndex % art.length]}.jpeg`}/>
          <div aria-live="polite">
            <small>Projects / {projectIndex+1} of {AERION_PROJECTS.length}</small>
            <h2>{project.name}</h2>
            <p>{project.summary}</p>
          </div>
          <div className="controls">
            {[-1,1].map(direction => <button key={direction} className="pill" aria-label={direction<0?'Previous project':'Next project'}
              onClick={() => setProjectIndex((projectIndex+direction+ AERION_PROJECTS.length)%AERION_PROJECTS.length)}>
              {direction<0?<ArrowLeft/>:<ArrowRight/>}
            </button>)}
            <button onClick={() => dashboard('projects')}>All projects</button>
          </div>
        </section>
        <section id="onebeat" onPointerMove={event => {
          const bounds = event.currentTarget.getBoundingClientRect();
          event.currentTarget.style.setProperty('--cursor', String((event.clientX-bounds.left)/bounds.width));
        }}>
          <div className="wave" aria-hidden="true">
            {Array.from({length: 75}, (_, index) => <i key={index} style={{
              '--position': index/74,
              animationDelay: -index*.13+'s',
              height: 15+Math.abs(Math.sin(index*.32))*65+'%',
            } as React.CSSProperties}/>)}
          </div>
          <small>Music platform</small>
          <h2>OneBeat</h2>
          <p>Discover and stream music together. Built by AERION and Rych BioTech.</p>
          <button className="pill" onClick={() => dashboard('onebeat')}>Meet the developers <ArrowDown size={16}/></button>
        </section>
        <section id="teams">
          {(['RED','BLUE'] as const).map(team => <article key={team}>
            <h2>{TEAM_SPECS[team].title}</h2>
            <p>{TEAM_SPECS[team].focus}</p>
            <button className="pill" onClick={() => join(team)}>Join Team {team} <ArrowUpRight size={16}/></button>
          </article>)}
        </section>
        <section id="dashboard">
          <AerionDashboardCard activeTab={dashboardTab} onChangeTab={setDashboardTab}
            githubUser={authStatus.user} onChooseTeam={join} onOpenPortal={() => setPortalOpen(true)}/>
        </section>
      </main>
      <ApplicationPortal
        isOpen={portalOpen}
        selectedTeam={selectedTeam}
        authStatus={authStatus}
        onSelectTeam={selectTeam}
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
