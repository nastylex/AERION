import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Github,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { TEAM_SPECS } from '../data/aerionData';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';

export interface GitHubAuthStatus {
  connected: boolean;
  configured: boolean;
  isAdmin: boolean;
  adminRepo: string;
  issueAutomationEnabled: boolean;
  redirectUri?: string;
  clientIdPrefix?: string | null;
  appSettingsUrl?: string | null;
  appName?: string | null;
  user: {
    id: number;
    login: string;
    name: string | null;
    avatarUrl: string;
    profileUrl: string;
  } | null;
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
  onClose: () => void;
  onAuthUpdated: () => Promise<void>;
}

async function readApiJson<T>(response: Response): Promise<T> {
  const body = await response.text();
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new Error(
      `The server returned an unexpected response (HTTP ${response.status}). Please try again later.`,
    );
  }
}

export function ApplicationPortal({
  isOpen,
  selectedTeam,
  authStatus,
  onSelectTeam,
  onClose,
  onAuthUpdated,
}: ApplicationPortalProps) {
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState(TEAM_SPECS[selectedTeam].departments[0]);
  const [skills, setSkills] = useState('');
  const [motivation, setMotivation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [myApps, setMyApps] = useState<TeamApplicationItem[]>([]);
  const [adminApps, setAdminApps] = useState<TeamApplicationItem[]>([]);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDepartment(TEAM_SPECS[selectedTeam].departments[0]);
  }, [selectedTeam]);

  useEffect(() => {
    if (authStatus.user?.name && !fullName) {
      setFullName(authStatus.user.name);
    }
  }, [authStatus.user, fullName]);

  const fetchApplications = useCallback(async () => {
    if (!authStatus.connected) {
      setMyApps([]);
      setAdminApps([]);
      return;
    }
    try {
      const res = await fetch('/api/applications/mine', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as { applications: TeamApplicationItem[] };
        setMyApps(data.applications);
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
  }, [authStatus.connected, authStatus.isAdmin]);

  useEffect(() => {
    if (isOpen) {
      fetchApplications();
    }
  }, [isOpen, fetchApplications]);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const completeSuccess = async () => {
      stopPolling();
      popupRef.current = null;
      setConnecting(false);
      setAuthError(null);
      await onAuthUpdated();
      await fetchApplications();
    };

    const completeError = (errorMsg?: string) => {
      stopPolling();
      popupRef.current = null;
      setConnecting(false);
      setAuthError(errorMsg || 'GitHub authentication failed.');
    };

    const handleMessage = async (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        await completeSuccess();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        completeError(event.data.error);
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('aerion_oauth');
      channel.onmessage = async (event: MessageEvent) => {
        if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
          await completeSuccess();
        } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
          completeError(event.data.error);
        }
      };
    }

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      channel?.close();
      stopPolling();
    };
  }, [onAuthUpdated, fetchApplications]);

  if (!isOpen) return null;

  const handleGitHubSignIn = async () => {
    setAuthError(null);
    setConnecting(true);
    try {
      const response = await fetch('/api/auth/url', { credentials: 'include' });
      const data = await readApiJson<{ url?: string; error?: string }>(response);
      if (!response.ok || !data.url) {
        throw new Error(data.error || 'Unable to start GitHub OAuth flow.');
      }

      const popup = window.open(data.url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setAuthError('Popups are blocked. Please allow popups for this site and try again.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await onAuthUpdated();
        await fetchApplications();
      }, 500);
    } catch (err) {
      setConnecting(false);
      setAuthError(err instanceof Error ? err.message : 'GitHub sign-in error');
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
    await onAuthUpdated();
    setMyApps([]);
    setAdminApps([]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
        }),
      });
      const data = await readApiJson<{
        application?: TeamApplicationItem;
        error?: string;
      }>(res);
      if (!res.ok || !data.application) {
        throw new Error(data.error || 'Failed to submit application.');
      }
      setSkills('');
      setMotivation('');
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-white/15 bg-[#0b0d15] p-6 sm:p-8 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <p className="text-xs font-medium tracking-wide text-slate-400">
              AERION Foundation · Dual-Team Intake
            </p>
            <h2 id="portal-heading" className="mt-1 text-2xl font-bold text-white">
              Apply to AERION Team {selectedTeam === 'RED' ? 'Red' : 'Blue'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close application portal"
            className="rounded-md p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step 1: Team Selection */}
        <div className="mt-6">
          <p className="text-xs font-medium text-slate-400">01. Selected Team</p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSelectTeam('BLUE')}
              className={`rounded-md border px-4 py-3 text-left transition-colors ${
                selectedTeam === 'BLUE'
                  ? 'border-blue-500 bg-blue-700 text-white'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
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
                  : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <span className="block text-sm font-semibold">Team Red</span>
              <span className="mt-0.5 block text-xs text-white/80">
                Development, Engineering & Innovation
              </span>
            </button>
          </div>
        </div>

        {/* Step 2: GitHub Authentication */}
        <div className="mt-6 border-t border-white/10 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-400">
                02. GitHub Authentication
              </p>
              <p className="mt-1 text-sm text-slate-300">
                Sign in with GitHub so your username is verified automatically.
              </p>
            </div>

            {authStatus.connected && authStatus.user ? (
              <div className="flex items-center gap-3">
                <a
                  href={authStatus.user.profileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 text-sm font-medium text-white hover:underline"
                >
                  <img
                    src={authStatus.user.avatarUrl}
                    alt={authStatus.user.login}
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full"
                  />
                  <span>@{authStatus.user.login}</span>
                </a>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGitHubSignIn}
                disabled={connecting}
                className="flex items-center gap-2 whitespace-nowrap rounded-md bg-white px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-slate-200 disabled:opacity-60"
              >
                <Github className="h-4 w-4" />
                <span>{connecting ? 'Connecting...' : 'Sign in with GitHub'}</span>
              </button>
            )}
          </div>

          {!authStatus.configured && (
            <p className="mt-3 text-xs text-amber-300">
              GitHub sign-in is not configured yet.
            </p>
          )}

          {authError && (
            <div role="alert" className="mt-3 text-xs text-red-400">
              <span>{authError}</span>
              {authError.toLowerCase().includes('cookie') &&
                typeof window !== 'undefined' &&
                window.self !== window.top && (
                  <>
                    {' '}
                    <a
                      href={`${window.location.origin}/?join=${selectedTeam}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-400 underline"
                    >
                      <span>Open standalone tab</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </>
                )}
            </div>
          )}
        </div>

        {/* Step 3: Application Submission */}
        {authStatus.connected && authStatus.user && (
          <form onSubmit={handleSubmit} className="mt-6 border-t border-white/10 pt-6 space-y-4">
            <p className="text-xs font-medium text-slate-400">
              03. Application Details (Submitting as @{authStatus.user.login})
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="applicant-name"
                  className="block text-xs font-medium text-slate-300"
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
                  className="mt-1.5 w-full rounded-md border border-white/15 bg-[#07080d] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="applicant-department"
                  className="block text-xs font-medium text-slate-300"
                >
                  Preferred Department
                </label>
                <select
                  id="applicant-department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-white/15 bg-[#07080d] px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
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
                className="block text-xs font-medium text-slate-300"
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
                className="mt-1.5 w-full rounded-md border border-white/15 bg-[#07080d] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="applicant-motivation"
                className="block text-xs font-medium text-slate-300"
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
                className="mt-1.5 w-full rounded-md border border-white/15 bg-[#07080d] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {submitError && (
              <p role="alert" className="text-xs text-red-400">
                {submitError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-400">
                Creates a review issue for <span className="font-mono text-slate-200">@nastylex</span>{' '}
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
                  ? 'Creating Issue...'
                  : `Create Issue to Join Team ${isRed ? 'Red' : 'Blue'}`}
              </button>
            </div>
          </form>
        )}

        {/* Submitted Applications Tracker */}
        {authStatus.connected && myApps.length > 0 && (
          <div className="mt-6 border-t border-white/10 pt-6">
            <p className="text-xs font-medium text-slate-400">
              04. Your Application Status
            </p>
            <div className="mt-3 space-y-3">
              {myApps.map((item) => (
                <div
                  key={item.id}
                  className="rounded-md border border-white/10 bg-[#07080d] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-white">
                      AERION Team {item.team === 'RED' ? 'Red' : 'Blue'} ·{' '}
                      <span className="font-normal text-slate-300">
                        {item.department}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      {item.status === 'PENDING' && (
                        <>
                          <Clock className="h-3.5 w-3.5 text-amber-400" />
                          <span className="text-amber-300">PENDING</span>
                        </>
                      )}
                      {item.status === 'APPROVED' && (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          <span className="text-emerald-300">APPROVED</span>
                        </>
                      )}
                      {item.status === 'REJECTED' && (
                        <>
                          <XCircle className="h-3.5 w-3.5 text-red-400" />
                          <span className="text-red-300">REJECTED</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    <span>Applicant: @{item.githubUsername}</span>
                    {item.issueUrl && (
                      <a
                        href={item.issueUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-blue-400 hover:underline"
                      >
                        <span>GitHub Issue #{item.issueNumber}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {item.orgInvitationSent && item.orgName && (
                      <span className="text-emerald-300">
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
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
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
