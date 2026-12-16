import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Github,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { TEAM_SPECS } from '../data/aerionData';

export interface GitHubPublicUser {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  profileUrl: string;
  bio?: string | null;
  publicRepos?: number | null;
  followers?: number | null;
}

export interface GitHubAuthStatus {
  connected: boolean;
  configured: boolean;
  isAdmin: boolean;
  adminRepo: string;
  issueAutomationEnabled: boolean;
  authMethod?: 'oauth' | 'public_lookup' | null;
  user: GitHubPublicUser | null;
}

export interface TeamApplicationItem {
  id: string;
  githubUsername: string;
  githubAvatarUrl: string;
  githubProfileUrl: string;
  fullName: string;
  team: 'RED' | 'BLUE';
  department: string;
  skills: string;
  motivation: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  updatedAt: string;
  issueNumber: number | null;
  issueUrl: string | null;
  orgInvitationSent: boolean;
  orgName: string | null;
  decisionCommand: '/approve' | '/reject' | null;
  decisionBy: string | null;
}

interface ApplicationPortalProps {
  isOpen: boolean;
  selectedTeam: 'RED' | 'BLUE';
  authStatus: GitHubAuthStatus;
  onSelectTeam: (team: 'RED' | 'BLUE') => void;
  onUserSelected: (user: GitHubPublicUser | null) => void;
  onClose: () => void;
  onAuthUpdated: () => Promise<void>;
}

const USERNAME_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

async function fetchBrowserGitHubSearch(query: string): Promise<GitHubPublicUser[]> {
  const clean = query.trim().replace(/^@+/, '');
  if (!clean) return [];

  const results: GitHubPublicUser[] = [];
  const seen = new Set<string>();

  if (USERNAME_PATTERN.test(clean)) {
    try {
      const exactResp = await fetch(
        `https://api.github.com/users/${encodeURIComponent(clean)}`,
      );
      if (exactResp.ok) {
        const raw = (await exactResp.json()) as {
          id: number;
          login: string;
          name?: string | null;
          avatar_url: string;
          html_url: string;
          bio?: string | null;
          public_repos?: number;
          followers?: number;
        };
        if (raw.login) {
          seen.add(raw.login.toLowerCase());
          results.push({
            id: raw.id,
            login: raw.login,
            name: raw.name ?? null,
            avatarUrl: raw.avatar_url,
            profileUrl: raw.html_url,
            bio: raw.bio ?? null,
            publicRepos: typeof raw.public_repos === 'number' ? raw.public_repos : null,
            followers: typeof raw.followers === 'number' ? raw.followers : null,
          });
        }
      }
    } catch {
      // Fall through to search endpoint
    }
  }

  try {
    const searchResp = await fetch(
      `https://api.github.com/search/users?q=${encodeURIComponent(clean)}&per_page=6`,
    );
    if (searchResp.ok) {
      const data = (await searchResp.json()) as {
        items?: Array<{
          id: number;
          login: string;
          avatar_url: string;
          html_url: string;
        }>;
      };
      for (const item of data.items || []) {
        const key = item.login.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({
          id: item.id,
          login: item.login,
          name: null,
          avatarUrl: item.avatar_url,
          profileUrl: item.html_url,
        });
      }
    }
  } catch {
    // Ignore browser search fallback failures
  }

  return results;
}

export function ApplicationPortal({
  isOpen,
  selectedTeam,
  authStatus,
  onSelectTeam,
  onUserSelected,
  onClose,
  onAuthUpdated,
}: ApplicationPortalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [selectingLogin, setSelectingLogin] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<GitHubPublicUser[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState(TEAM_SPECS[selectedTeam].departments[0]);
  const [skills, setSkills] = useState('');
  const [motivation, setMotivation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [myApps, setMyApps] = useState<TeamApplicationItem[]>([]);
  const [adminApps, setAdminApps] = useState<TeamApplicationItem[]>([]);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const debounceRef = useRef<number | null>(null);
  const activeSearchIdRef = useRef(0);

  const activeUser = authStatus.user;

  useEffect(() => {
    setDepartment(TEAM_SPECS[selectedTeam].departments[0]);
  }, [selectedTeam]);

  useEffect(() => {
    if (activeUser?.name && !fullName) {
      setFullName(activeUser.name);
    }
  }, [activeUser, fullName]);

  const fetchApplications = useCallback(async () => {
    if (!activeUser) {
      setMyApps([]);
      setAdminApps([]);
      return;
    }
    try {
      const res = await fetch('/api/applications/mine', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as { applications: TeamApplicationItem[] };
        if (data.applications.length > 0) {
          setMyApps((prev) => {
            const byId = new Map<string, TeamApplicationItem>();
            for (const item of data.applications) byId.set(item.id, item);
            for (const item of prev) {
              if (!byId.has(item.id) && item.githubUsername.toLowerCase() === activeUser.login.toLowerCase()) {
                byId.set(item.id, item);
              }
            }
            return Array.from(byId.values()).sort((a, b) =>
              b.createdAt.localeCompare(a.createdAt),
            );
          });
        }
      }
      if (authStatus.isAdmin) {
        const adminRes = await fetch('/api/admin/applications', {
          credentials: 'include',
        });
        if (adminRes.ok) {
          const data = (await adminRes.json()) as {
            applications: TeamApplicationItem[];
          };
          setAdminApps(data.applications);
        }
      }
    } catch {
      // Ignore transient refresh failure
    }
  }, [activeUser, authStatus.isAdmin]);

  useEffect(() => {
    if (isOpen) {
      fetchApplications();
    }
  }, [isOpen, fetchApplications]);

  const runSearch = useCallback(async (raw: string) => {
    const cleaned = raw.trim().replace(/^@+/, '');
    if (!cleaned) {
      setSearchResults([]);
      setHasSearched(false);
      setLookupError(null);
      return;
    }

    const requestId = ++activeSearchIdRef.current;
    setSearching(true);
    setLookupError(null);

    try {
      const resp = await fetch(
        `/api/github/search?q=${encodeURIComponent(cleaned)}`,
        { credentials: 'include' },
      );

      let users: GitHubPublicUser[] = [];
      if (resp.status === 429) {
        users = await fetchBrowserGitHubSearch(cleaned);
      } else if (resp.ok) {
        const data = (await resp.json()) as {
          users?: GitHubPublicUser[];
          rateLimited?: boolean;
        };
        users = data.users || [];
        if (users.length === 0 && data.rateLimited) {
          users = await fetchBrowserGitHubSearch(cleaned);
        }
      } else {
        users = await fetchBrowserGitHubSearch(cleaned);
      }

      if (activeSearchIdRef.current !== requestId) return;
      setSearchResults(users);
      setHasSearched(true);
      if (users.length === 0) {
        setLookupError(`No public GitHub users found matching "${cleaned}".`);
      }
    } catch {
      if (activeSearchIdRef.current !== requestId) return;
      const fallbackUsers = await fetchBrowserGitHubSearch(cleaned);
      setSearchResults(fallbackUsers);
      setHasSearched(true);
      if (fallbackUsers.length === 0) {
        setLookupError('Could not reach GitHub public lookup right now.');
      }
    } finally {
      if (activeSearchIdRef.current === requestId) {
        setSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen || activeUser) return;
    const trimmed = searchQuery.trim().replace(/^@+/, '');
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (trimmed.length < 2) {
      if (!trimmed) {
        setSearchResults([]);
        setHasSearched(false);
        setLookupError(null);
      }
      return;
    }
    debounceRef.current = window.setTimeout(() => {
      runSearch(trimmed);
    }, 350);

    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [searchQuery, isOpen, activeUser, runSearch]);

  if (!isOpen) return null;

  const handleSelectProfile = async (candidate: GitHubPublicUser) => {
    setLookupError(null);
    setSelectingLogin(candidate.login);
    try {
      let hydrated = candidate;
      if (candidate.name === null && candidate.bio === undefined) {
        try {
          const detailResp = await fetch(
            `/api/github/user/${encodeURIComponent(candidate.login)}`,
            { credentials: 'include' },
          );
          if (detailResp.ok) {
            const detailData = (await detailResp.json()) as {
              user?: GitHubPublicUser;
            };
            if (detailData.user) hydrated = detailData.user;
          }
        } catch {
          // Keep candidate details
        }
      }

      const res = await fetch('/api/profile/select', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: hydrated.login }),
      });

      if (res.ok) {
        const data = (await res.json()) as { user?: GitHubPublicUser };
        const selected = data.user || hydrated;
        onUserSelected(selected);
        if (selected.name) {
          setFullName((prev) => prev || selected.name || '');
        }
        setSearchResults([]);
        setHasSearched(false);
        await onAuthUpdated();
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setLookupError(errData.error || 'Could not select GitHub profile.');
      }
    } catch {
      onUserSelected(candidate);
      setSearchResults([]);
      setHasSearched(false);
    } finally {
      setSelectingLogin(null);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchQuery.trim().replace(/^@+/, '');
    if (!cleaned) return;

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    if (USERNAME_PATTERN.test(cleaned)) {
      setSearching(true);
      setLookupError(null);
      try {
        const exactResp = await fetch(
          `/api/github/user/${encodeURIComponent(cleaned)}`,
          { credentials: 'include' },
        );
        if (exactResp.ok) {
          const data = (await exactResp.json()) as { user?: GitHubPublicUser };
          if (data.user) {
            await handleSelectProfile(data.user);
            setSearching(false);
            return;
          }
        }
      } catch {
        // Fall through to search
      }
      setSearching(false);
    }

    await runSearch(cleaned);
  };

  const handleClearProfile = async () => {
    try {
      await fetch('/api/profile/clear', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore network errors
    }
    onUserSelected(null);
    setMyApps([]);
    setAdminApps([]);
    setSearchQuery('');
    setSearchResults([]);
    setHasSearched(false);
    setLookupError(null);
    await onAuthUpdated();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser) return;

    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          team: selectedTeam,
          department,
          fullName,
          skills,
          motivation,
          githubUsername: activeUser.login,
        }),
      });
      const data = (await res.json()) as {
        application?: TeamApplicationItem;
        error?: string;
      };
      if (!res.ok || !data.application) {
        throw new Error(data.error || 'Failed to submit application.');
      }
      setSkills('');
      setMotivation('');
      setMyApps((prev) => [
        data.application!,
        ...prev.filter((item) => item.id !== data.application!.id),
      ]);
      await fetchApplications();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSync = async (id: string) => {
    setSyncingId(id);
    try {
      await fetch(`/api/applications/${encodeURIComponent(id)}/sync`, {
        method: 'POST',
        credentials: 'include',
      });
      await fetchApplications();
    } finally {
      setSyncingId(null);
    }
  };

  const handleAdminDecision = async (id: string, command: '/approve' | '/reject') => {
    setSyncingId(id);
    try {
      await fetch(`/api/admin/applications/${encodeURIComponent(id)}/decision`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command }),
      });
      await fetchApplications();
    } finally {
      setSyncingId(null);
    }
  };

  const isRed = selectedTeam === 'RED';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
    >
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-[#f5f4f7]/15 bg-[#151210] p-6 sm:p-8 text-[#f5f4f7] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#f5f4f7]/10 pb-5">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#f5f4f7]/60">
              AERION Foundation · Dual-Team Intake
            </p>
            <h2 id="portal-heading" className="mt-1 text-3xl font-normal tracking-tight text-[#f5f4f7]">
              Apply to AERION Team {selectedTeam === 'RED' ? 'Red' : 'Blue'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close application portal"
            className="rounded-md p-2 text-[#f5f4f7]/60 transition-colors hover:bg-[#f5f4f7]/10 hover:text-[#f5f4f7] focus-visible:outline-2 focus-visible:outline-[#e7bd64]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step 1: Team Selection */}
        <div className="mt-6">
          <p className="text-xs font-medium text-[#f5f4f7]/60">01. Selected Team</p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSelectTeam('BLUE')}
              className={`rounded-md border px-4 py-3 text-left transition-colors ${
                selectedTeam === 'BLUE'
                  ? 'border-blue-500 bg-blue-700 text-white'
                  : 'border-[#f5f4f7]/15 bg-white/5 text-[#f5f4f7]/80 hover:bg-white/10'
              }`}
            >
              <span className="block text-sm font-semibold">Team Blue</span>
              <span className="mt-0.5 block text-xs text-white/80">
                Operations, Intelligence & Strategy
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTeam('RED')}
              className={`rounded-md border px-4 py-3 text-left transition-colors ${
                selectedTeam === 'RED'
                  ? 'border-red-500 bg-red-700 text-white'
                  : 'border-[#f5f4f7]/15 bg-white/5 text-[#f5f4f7]/80 hover:bg-white/10'
              }`}
            >
              <span className="block text-sm font-semibold">Team Red</span>
              <span className="mt-0.5 block text-xs text-white/80">
                Development, Engineering & Innovation
              </span>
            </button>
          </div>
        </div>

        {/* Step 2: Public GitHub Profile Fetcher */}
        <div className="mt-6 border-t border-[#f5f4f7]/10 pt-6">
          <div>
            <p className="text-xs font-medium text-[#f5f4f7]/60">
              02. GitHub Public Profile Lookup
            </p>
            <p className="mt-1 text-sm text-[#f5f4f7]/80">
              Search your GitHub username to fetch your handle and public profile picture.
            </p>
          </div>

          {activeUser ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#f5f4f7]/15 bg-[#0e0904] p-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <img
                  src={activeUser.avatarUrl}
                  alt={activeUser.login}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full border border-[#f5f4f7]/20 object-cover bg-[#17141d]"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#f5f4f7] truncate">
                      {activeUser.name || `@${activeUser.login}`}
                    </span>
                    <a
                      href={activeUser.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs text-[#e7bd64] hover:underline"
                    >
                      <span>@{activeUser.login}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  {activeUser.bio ? (
                    <p className="mt-1 line-clamp-1 text-xs text-[#f5f4f7]/65">
                      {activeUser.bio}
                    </p>
                  ) : (
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#e7bd64]">
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>Public GitHub profile attached</span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleClearProfile}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#f5f4f7]/15 px-3 py-1.5 text-xs font-medium text-[#f5f4f7]/80 transition-colors hover:bg-[#f5f4f7]/10 hover:text-[#f5f4f7]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Change User</span>
              </button>
            </div>
          ) : (
            <div className="mt-4">
              <form onSubmit={handleSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#f5f4f7]/50" />
                  <input
                    id="github-username-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Enter GitHub username or search query..."
                    aria-label="Search GitHub username"
                    autoComplete="off"
                    className="w-full rounded-md border border-[#f5f4f7]/15 bg-[#0e0904] py-2.5 pl-9 pr-3 text-sm text-[#f5f4f7] placeholder:text-[#f5f4f7]/40 focus:border-[#e7bd64] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !searchQuery.trim()}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-[#f5f4f7] px-4 py-2.5 text-xs font-semibold text-[#151510] transition-colors hover:bg-white disabled:opacity-50"
                >
                  {searching ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Github className="h-4 w-4" />
                  )}
                  <span>{searching ? 'Searching...' : 'Fetch'}</span>
                </button>
              </form>

              {lookupError && (
                <p role="alert" className="mt-2.5 text-xs text-red-400">
                  {lookupError}
                </p>
              )}

              {searchResults.length > 0 && (
                <div className="mt-3 divide-y divide-[#f5f4f7]/10 rounded-lg border border-[#f5f4f7]/15 bg-[#0e0904] overflow-hidden">
                  {searchResults.map((candidate) => (
                    <div
                      key={candidate.login}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-[#f5f4f7]/5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={candidate.avatarUrl}
                          alt={candidate.login}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="h-9 w-9 shrink-0 rounded-full border border-[#f5f4f7]/15 object-cover bg-[#17141d]"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-[#f5f4f7]">
                              @{candidate.login}
                            </span>
                            {candidate.name && (
                              <span className="truncate text-xs text-[#f5f4f7]/60">
                                {candidate.name}
                              </span>
                            )}
                          </div>
                          {candidate.bio && (
                            <p className="truncate text-xs text-[#f5f4f7]/60">
                              {candidate.bio}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSelectProfile(candidate)}
                        disabled={selectingLogin === candidate.login}
                        className="shrink-0 rounded-md border border-[#f5f4f7]/20 bg-[#f5f4f7]/10 px-3 py-1.5 text-xs font-semibold text-[#f5f4f7] transition-colors hover:bg-[#f5f4f7] hover:text-[#151510] disabled:opacity-60"
                      >
                        {selectingLogin === candidate.login ? 'Selecting...' : 'Select'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {hasSearched && !searching && searchResults.length === 0 && !lookupError && (
                <p className="mt-2.5 text-xs text-[#f5f4f7]/60">
                  No matching public GitHub accounts found.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Step 3: Application Submission */}
        {activeUser && (
          <form onSubmit={handleSubmit} className="mt-6 border-t border-[#f5f4f7]/10 pt-6 space-y-4">
            <p className="text-xs font-medium text-[#f5f4f7]/60">
              03. Application Details (Submitting as @{activeUser.login})
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="applicant-name"
                  className="block text-xs font-medium text-[#f5f4f7]/85"
                >
                  Full Name
                </label>
                <input
                  id="applicant-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="mt-1.5 w-full rounded-md border border-[#f5f4f7]/15 bg-[#0e0904] px-3 py-2 text-sm text-[#f5f4f7] placeholder:text-[#f5f4f7]/40 focus:border-[#e7bd64] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="applicant-department"
                  className="block text-xs font-medium text-[#f5f4f7]/85"
                >
                  Preferred Department
                </label>
                <select
                  id="applicant-department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-[#f5f4f7]/15 bg-[#0e0904] px-3 py-2 text-sm text-[#f5f4f7] focus:border-[#e7bd64] focus:outline-none"
                >
                  {TEAM_SPECS[selectedTeam].departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="applicant-skills"
                className="block text-xs font-medium text-[#f5f4f7]/85"
              >
                Core Skills & Technical Stack
              </label>
              <input
                id="applicant-skills"
                type="text"
                required
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
                placeholder="e.g. TypeScript, Linux networking, RF/mesh systems, UI design"
                className="mt-1.5 w-full rounded-md border border-[#f5f4f7]/15 bg-[#0e0904] px-3 py-2 text-sm text-[#f5f4f7] placeholder:text-[#f5f4f7]/40 focus:border-[#e7bd64] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="applicant-motivation"
                className="block text-xs font-medium text-[#f5f4f7]/85"
              >
                Why do you want to join AERION Team {isRed ? 'Red' : 'Blue'}?
              </label>
              <textarea
                id="applicant-motivation"
                required
                rows={3}
                value={motivation}
                onChange={(e) => setMotivation(e.target.value)}
                placeholder="Share what you want to build or lead within AERION Foundation."
                className="mt-1.5 w-full rounded-md border border-[#f5f4f7]/15 bg-[#0e0904] px-3 py-2 text-sm text-[#f5f4f7] placeholder:text-[#f5f4f7]/40 focus:border-[#e7bd64] focus:outline-none"
              />
            </div>

            {submitError && (
              <p role="alert" className="text-xs text-red-400">
                {submitError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[#f5f4f7]/60">
                Submits your application for <span className="font-mono text-[#f5f4f7]">@nastylex</span>{' '}
                with status PENDING.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className={`whitespace-nowrap rounded-md px-5 py-2.5 text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
                  isRed
                    ? 'bg-red-600 hover:bg-red-500'
                    : 'bg-blue-600 hover:bg-blue-500'
                }`}
              >
                {submitting
                  ? 'Submitting...'
                  : `Submit Application to Team ${isRed ? 'Red' : 'Blue'}`}
              </button>
            </div>
          </form>
        )}

        {/* Submitted Applications Tracker */}
        {activeUser && myApps.length > 0 && (
          <div className="mt-6 border-t border-[#f5f4f7]/10 pt-6">
            <p className="text-xs font-medium text-[#f5f4f7]/60">
              04. Your Application Status
            </p>
            <div className="mt-3 space-y-3">
              {myApps.map((item) => (
                <div
                  key={item.id}
                  className="rounded-md border border-[#f5f4f7]/15 bg-[#0e0904] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[#f5f4f7]">
                      AERION Team {item.team === 'RED' ? 'Red' : 'Blue'} ·{' '}
                      <span className="font-normal text-[#f5f4f7]/75">
                        {item.department}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      {item.status === 'PENDING' && (
                        <>
                          <Clock className="h-3.5 w-3.5 text-[#F0A060]" />
                          <span className="text-[#f7e6c4]">PENDING</span>
                        </>
                      )}
                      {item.status === 'APPROVED' && (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#e7bd64]" />
                          <span className="text-[#e7bd64]">APPROVED</span>
                        </>
                      )}
                      {item.status === 'REJECTED' && (
                        <>
                          <XCircle className="h-3.5 w-3.5 text-[#FF7FB0]" />
                          <span className="text-[#FF7FB0]">REJECTED</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[#f5f4f7]/65">
                    <span className="inline-flex items-center gap-1.5">
                      <img
                        src={item.githubAvatarUrl}
                        alt={item.githubUsername}
                        referrerPolicy="no-referrer"
                        className="h-4 w-4 rounded-full object-cover"
                      />
                      <span>@{item.githubUsername}</span>
                    </span>
                    {item.issueUrl && (
                      <a
                        href={item.issueUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#e7bd64] hover:underline"
                      >
                        <span>GitHub Issue #{item.issueNumber}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {item.orgInvitationSent && item.orgName && (
                      <span className="text-[#e7bd64]">
                        Org invitation dispatched to {item.orgName}
                      </span>
                    )}
                  </div>

                  {item.issueUrl && item.status === 'PENDING' && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => handleSync(item.id)}
                        disabled={syncingId === item.id}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#f5f4f7]/15 px-3 py-1.5 text-xs font-medium text-[#f5f4f7] hover:bg-[#f5f4f7]/10"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${syncingId === item.id ? 'animate-spin' : ''}`}
                        />
                        <span>Check GitHub Issue Decision</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Admin Review Section for @nastylex */}
        {authStatus.isAdmin && (
          <div className="mt-6 border-t border-white/10 pt-6">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <ShieldCheck className="h-4 w-4 text-blue-400" />
              <span>Admin Approval Queue (@nastylex)</span>
            </div>
            {adminApps.length === 0 ? (
              <p className="mt-2 text-xs text-slate-400">
                No applications submitted yet in this session.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {adminApps.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-md border border-white/10 bg-[#07080d] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-white">
                        @{item.githubUsername} — Team {item.team}
                      </div>
                      <span className="text-xs font-mono text-slate-300">
                        {item.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {item.department} · {item.skills}
                    </p>
                    <p className="mt-2 text-xs text-slate-300">{item.motivation}</p>
                    {item.status === 'PENDING' && (
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAdminDecision(item.id, '/approve')}
                          disabled={syncingId === item.id}
                          className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          /approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdminDecision(item.id, '/reject')}
                          disabled={syncingId === item.id}
                          className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                        >
                          /reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
