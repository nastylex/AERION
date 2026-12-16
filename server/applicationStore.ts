import crypto from 'node:crypto';
import {
  getOrgInstallationToken,
  getRepoInstallationToken,
} from './githubAppAuth.ts';

export type TeamChoice = 'RED' | 'BLUE';
export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface TeamApplication {
  id: string;
  githubUsername: string;
  githubAvatarUrl: string;
  githubProfileUrl: string;
  fullName: string;
  team: TeamChoice;
  department: string;
  skills: string;
  motivation: string;
  status: ApplicationStatus;
  createdAt: string;
  updatedAt: string;
  issueNumber: number | null;
  issueUrl: string | null;
  orgInvitationSent: boolean;
  orgName: string | null;
  decisionCommand: '/approve' | '/reject' | null;
  decisionBy: string | null;
}

const globalStore = globalThis as typeof globalThis & {
  __aerionApplications?: Map<string, TeamApplication>;
  __aerionApplicationsLastSyncAt?: number;
};

const applications = (globalStore.__aerionApplications ??= new Map<string, TeamApplication>());

const DEFAULT_ADMIN_REPO = 'nastylex/AERION';
const DEFAULT_ADMIN_USERNAME = 'nastylex';
const ISSUE_SYNC_TTL_MS = 15 * 1000;

function cleanEnv(name: string): string {
  let raw = process.env[name]?.trim() || '';
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    raw = raw.slice(1, -1).trim();
  }
  return raw;
}

export function getAdminUsername(): string {
  return (cleanEnv('GITHUB_ADMIN_USERNAME') || DEFAULT_ADMIN_USERNAME).toLowerCase();
}

export function resolveAdminRepo(): { owner: string; repoName: string; fullRepo: string } | null {
  const raw = (cleanEnv('GITHUB_ADMIN_REPO') || DEFAULT_ADMIN_REPO)
    .replace(/^\/+|\/+$/g, '');
  if (!raw) return null;
  if (!raw.includes('/')) {
    const owner = getAdminUsername();
    return { owner, repoName: raw, fullRepo: `${owner}/${raw}` };
  }
  const [owner, repoName] = raw.split('/');
  if (!owner || !repoName) return null;
  return { owner, repoName, fullRepo: `${owner}/${repoName}` };
}

export function getTargetOrgForTeam(team: TeamChoice): string | null {
  const trimmed =
    team === 'RED'
      ? cleanEnv('GITHUB_RED_ORG')
      : cleanEnv('GITHUB_BLUE_ORG');
  return trimmed ? trimmed : null;
}

function getGitHubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'AERION-Foundation-Portal',
    'Content-Type': 'application/json',
  };
}

interface GitHubIssueItem {
  number: number;
  html_url: string;
  title: string;
  body: string | null;
  created_at: string;
  updated_at: string;
  pull_request?: unknown;
  labels?: Array<{ name?: string } | string>;
  user?: { login?: string; avatar_url?: string; html_url?: string };
}

function extractField(body: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = body.match(new RegExp(`-\\s*\\*\\*${escaped}\\*\\*:\\s*(.+)`, 'i'));
  return match ? match[1].trim() : '';
}

function extractSection(body: string, heading: string, nextHeading?: string): string {
  const startMarker = `#### ${heading}`;
  const startIdx = body.indexOf(startMarker);
  if (startIdx === -1) return '';
  const contentStart = startIdx + startMarker.length;
  let endIdx = body.length;
  if (nextHeading) {
    const nextIdx = body.indexOf(`#### ${nextHeading}`, contentStart);
    if (nextIdx !== -1) endIdx = nextIdx;
  } else {
    const hrIdx = body.indexOf('\n---', contentStart);
    if (hrIdx !== -1) endIdx = hrIdx;
  }
  return body.slice(contentStart, endIdx).trim();
}

function parseIssueIntoApplication(issue: GitHubIssueItem): TeamApplication | null {
  if (issue.pull_request || !issue.body) return null;
  const body = issue.body;
  if (!body.includes('### AERION Foundation Team Application')) {
    return null;
  }

  const rawUsername = extractField(body, 'Applicant GitHub Username').replace(/^@/, '');
  const fullName = extractField(body, 'Applicant Name');
  const teamField = extractField(body, 'Selected Team').toUpperCase();
  const team: TeamChoice = teamField.includes('RED')
    ? 'RED'
    : teamField.includes('BLUE')
      ? 'BLUE'
      : issue.title.toUpperCase().includes('[TEAM RED]')
        ? 'RED'
        : 'BLUE';
  const department = extractField(body, 'Primary Department') || 'General';
  const appId = extractField(body, 'Application ID') || `issue_${issue.number}`;
  const skills = extractSection(body, 'Technical Skills & Background', `Why Join AERION Team ${team}`);
  const motivation = extractSection(body, `Why Join AERION Team ${team}`);

  const labelNames = (issue.labels || []).map((l) =>
    (typeof l === 'string' ? l : l.name || '').toLowerCase(),
  );
  let status: ApplicationStatus = 'PENDING';
  let decisionCommand: '/approve' | '/reject' | null = null;
  if (labelNames.includes('application-approved')) {
    status = 'APPROVED';
    decisionCommand = '/approve';
  } else if (labelNames.includes('application-rejected')) {
    status = 'REJECTED';
    decisionCommand = '/reject';
  }

  const existing = applications.get(appId);
  if (existing) {
    return {
      ...existing,
      status: existing.status !== 'PENDING' ? existing.status : status,
      decisionCommand: existing.decisionCommand ?? decisionCommand,
      issueNumber: issue.number,
      issueUrl: issue.html_url,
      updatedAt: issue.updated_at || existing.updatedAt,
    };
  }

  const username = rawUsername || issue.user?.login || 'applicant';
  return {
    id: appId,
    githubUsername: username,
    githubAvatarUrl: `https://github.com/${encodeURIComponent(username)}.png`,
    githubProfileUrl: `https://github.com/${encodeURIComponent(username)}`,
    fullName: fullName || username,
    team,
    department,
    skills: skills || 'Submitted via GitHub Issue',
    motivation: motivation || 'Submitted via GitHub Issue',
    status,
    createdAt: issue.created_at || new Date().toISOString(),
    updatedAt: issue.updated_at || issue.created_at || new Date().toISOString(),
    issueNumber: issue.number,
    issueUrl: issue.html_url,
    orgInvitationSent: status === 'APPROVED' && Boolean(getTargetOrgForTeam(team)),
    orgName: getTargetOrgForTeam(team),
    decisionCommand,
    decisionBy: status === 'PENDING' ? null : getAdminUsername(),
  };
}

export async function syncApplicationsFromGitHubIssues(force = false): Promise<void> {
  const now = Date.now();
  const lastSync = globalStore.__aerionApplicationsLastSyncAt ?? 0;
  if (!force && applications.size > 0 && now - lastSync < ISSUE_SYNC_TTL_MS) {
    return;
  }

  const resolved = resolveAdminRepo();
  if (!resolved) return;

  const { owner, repoName } = resolved;
  const token = await getRepoInstallationToken(owner, repoName);
  if (!token) return;

  try {
    const response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/issues?state=all&per_page=100`,
      { headers: getGitHubHeaders(token) },
    );
    if (!response.ok) return;

    const issues = (await response.json()) as GitHubIssueItem[];
    for (const issue of issues) {
      const parsed = parseIssueIntoApplication(issue);
      if (parsed) {
        applications.set(parsed.id, parsed);
      }
    }
    globalStore.__aerionApplicationsLastSyncAt = now;
  } catch (err) {
    console.warn('GitHub issues sync warning:', err instanceof Error ? err.message : err);
  }
}

export async function createGitHubIssueForApplication(
  appRecord: TeamApplication,
): Promise<{ issueNumber: number; issueUrl: string } | null> {
  const resolved = resolveAdminRepo();
  if (!resolved) {
    return null;
  }

  const { owner, repoName } = resolved;
  const token = await getRepoInstallationToken(owner, repoName);
  if (!token) {
    return null;
  }

  const title = `[TEAM ${appRecord.team}] Membership Application — @${appRecord.githubUsername}`;
  const body = [
    `### AERION Foundation Team Application`,
    ``,
    `- **Applicant GitHub Username**: @${appRecord.githubUsername}`,
    `- **Applicant Name**: ${appRecord.fullName}`,
    `- **Selected Team**: AERION TEAM ${appRecord.team}`,
    `- **Primary Department**: ${appRecord.department}`,
    `- **Application Status**: ${appRecord.status}`,
    `- **Application ID**: ${appRecord.id}`,
    ``,
    `#### Technical Skills & Background`,
    appRecord.skills,
    ``,
    `#### Why Join AERION Team ${appRecord.team}`,
    appRecord.motivation,
    ``,
    `---`,
    `Admin Review Commands (comment on this issue):`,
    `- \`/approve\` to accept and trigger Team ${appRecord.team} organization invitation`,
    `- \`/reject\` to decline`,
  ].join('\n');

  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/issues`,
    {
      method: 'POST',
      headers: getGitHubHeaders(token),
      body: JSON.stringify({
        title,
        body,
        labels: [`team-${appRecord.team.toLowerCase()}`, 'application-pending'],
      }),
    },
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.warn(`GitHub issue creation failed (${response.status}): ${errText}`);
    return null;
  }

  const data = (await response.json()) as { number: number; html_url: string };
  return {
    issueNumber: data.number,
    issueUrl: data.html_url,
  };
}

export async function inviteUserToTeamOrg(
  githubUsername: string,
  team: TeamChoice,
): Promise<{ invited: boolean; orgName: string | null }> {
  const orgName = getTargetOrgForTeam(team);
  if (!orgName) {
    return { invited: false, orgName };
  }

  const token = await getOrgInstallationToken(orgName);
  if (!token) {
    return { invited: false, orgName };
  }

  const response = await fetch(
    `https://api.github.com/orgs/${encodeURIComponent(orgName)}/memberships/${encodeURIComponent(githubUsername)}`,
    {
      method: 'PUT',
      headers: getGitHubHeaders(token),
      body: JSON.stringify({ role: 'member' }),
    },
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.warn(`GitHub org invite failed for ${orgName}/${githubUsername} (${response.status}): ${errText}`);
    return { invited: false, orgName };
  }

  return { invited: true, orgName };
}

async function syncIssueDecisionLabels(
  issueNumber: number,
  team: TeamChoice,
  newStatus: ApplicationStatus,
): Promise<void> {
  const resolved = resolveAdminRepo();
  if (!resolved) return;

  const { owner, repoName } = resolved;
  const token = await getRepoInstallationToken(owner, repoName);
  if (!token) return;

  const statusLabel =
    newStatus === 'APPROVED' ? 'application-approved' : 'application-rejected';

  await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/issues/${issueNumber}/labels`,
    {
      method: 'PUT',
      headers: getGitHubHeaders(token),
      body: JSON.stringify({
        labels: [`team-${team.toLowerCase()}`, statusLabel],
      }),
    },
  ).catch((err) => console.warn('Failed to update issue labels:', err));
}

export async function postGitHubDecisionComment(
  issueNumber: number,
  command: '/approve' | '/reject',
  newStatus: ApplicationStatus,
  orgInvited: boolean,
  orgName: string | null,
): Promise<void> {
  const resolved = resolveAdminRepo();
  if (!resolved) return;

  const { owner, repoName } = resolved;
  const token = await getRepoInstallationToken(owner, repoName);
  if (!token) return;

  const commentLines = [
    `Decision processed via \`${command}\``,
    `- **Application Status**: ${newStatus}`,
  ];
  if (newStatus === 'APPROVED') {
    commentLines.push(
      orgInvited && orgName
        ? `- **Organization Invitation**: Sent to \`${orgName}\``
        : `- **Organization Invitation**: Queued (configure \`GITHUB_RED_ORG\` / \`GITHUB_BLUE_ORG\` and install the GitHub App on those organizations)`,
    );
  }

  await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/issues/${issueNumber}/comments`,
    {
      method: 'POST',
      headers: getGitHubHeaders(token),
      body: JSON.stringify({ body: commentLines.join('\n') }),
    },
  ).catch((err) => console.warn('Failed to post decision comment:', err));
}

export async function checkGitHubIssueCommentsForDecision(
  appRecord: TeamApplication,
): Promise<TeamApplication> {
  const resolved = resolveAdminRepo();
  if (!resolved || !appRecord.issueNumber) {
    return appRecord;
  }

  const { owner, repoName } = resolved;
  const token = await getRepoInstallationToken(owner, repoName);
  if (!token) {
    return appRecord;
  }
  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/issues/${appRecord.issueNumber}/comments`,
    {
      headers: getGitHubHeaders(token),
    },
  );
  if (!response.ok) return appRecord;

  const comments = (await response.json()) as Array<{
    body?: string;
    user?: { login?: string };
  }>;

  const adminLogin = getAdminUsername();
  for (let i = comments.length - 1; i >= 0; i--) {
    const comment = comments[i];
    const author = comment.user?.login?.toLowerCase();
    const text = (comment.body || '').trim();
    if (author !== adminLogin && author !== owner.toLowerCase()) continue;

    if (text.startsWith('/approve')) {
      return applyApplicationDecision(appRecord.id, '/approve', author || adminLogin, false);
    }
    if (text.startsWith('/reject')) {
      return applyApplicationDecision(appRecord.id, '/reject', author || adminLogin, false);
    }
  }

  return appRecord;
}

export async function createApplicationRecord(input: {
  githubUsername: string;
  githubAvatarUrl: string;
  githubProfileUrl: string;
  fullName: string;
  team: TeamChoice;
  department: string;
  skills: string;
  motivation: string;
}): Promise<TeamApplication> {
  const now = new Date().toISOString();
  const record: TeamApplication = {
    id: `app_${crypto.randomBytes(6).toString('hex')}`,
    githubUsername: input.githubUsername,
    githubAvatarUrl: input.githubAvatarUrl,
    githubProfileUrl: input.githubProfileUrl,
    fullName: input.fullName,
    team: input.team,
    department: input.department,
    skills: input.skills,
    motivation: input.motivation,
    status: 'PENDING',
    createdAt: now,
    updatedAt: now,
    issueNumber: null,
    issueUrl: null,
    orgInvitationSent: false,
    orgName: getTargetOrgForTeam(input.team),
    decisionCommand: null,
    decisionBy: null,
  };

  const issue = await createGitHubIssueForApplication(record);
  if (issue) {
    record.issueNumber = issue.issueNumber;
    record.issueUrl = issue.issueUrl;
  }

  applications.set(record.id, record);
  return record;
}

export async function applyApplicationDecision(
  id: string,
  command: '/approve' | '/reject',
  decidedBy: string,
  shouldCommentOnIssue = true,
): Promise<TeamApplication> {
  let existing = applications.get(id);
  if (!existing) {
    await syncApplicationsFromGitHubIssues(true);
    existing = applications.get(id);
  }
  if (!existing) {
    throw new Error('Application not found');
  }

  const nextStatus: ApplicationStatus = command === '/approve' ? 'APPROVED' : 'REJECTED';
  let orgInvitationSent = existing.orgInvitationSent;
  let orgName = existing.orgName;

  if (nextStatus === 'APPROVED' && !existing.orgInvitationSent) {
    const inviteResult = await inviteUserToTeamOrg(existing.githubUsername, existing.team);
    orgInvitationSent = inviteResult.invited;
    orgName = inviteResult.orgName;
  }

  const updated: TeamApplication = {
    ...existing,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
    orgInvitationSent,
    orgName,
    decisionCommand: command,
    decisionBy: decidedBy,
  };

  applications.set(id, updated);

  if (updated.issueNumber) {
    await syncIssueDecisionLabels(updated.issueNumber, updated.team, nextStatus);
  }

  if (shouldCommentOnIssue && updated.issueNumber) {
    await postGitHubDecisionComment(
      updated.issueNumber,
      command,
      nextStatus,
      orgInvitationSent,
      orgName,
    );
  }

  return updated;
}

export async function getApplicationsByUser(githubUsername: string): Promise<TeamApplication[]> {
  await syncApplicationsFromGitHubIssues();
  const target = githubUsername.toLowerCase();
  return Array.from(applications.values())
    .filter((app) => app.githubUsername.toLowerCase() === target)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getAllApplications(): Promise<TeamApplication[]> {
  await syncApplicationsFromGitHubIssues();
  return Array.from(applications.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export async function getApplicationById(id: string): Promise<TeamApplication | null> {
  const cached = applications.get(id);
  if (cached) return cached;
  await syncApplicationsFromGitHubIssues(true);
  return applications.get(id) ?? null;
}

export async function findApplicationByIssueNumber(
  issueNumber: number,
): Promise<TeamApplication | null> {
  for (const app of applications.values()) {
    if (app.issueNumber === issueNumber) return app;
  }
  await syncApplicationsFromGitHubIssues(true);
  for (const app of applications.values()) {
    if (app.issueNumber === issueNumber) return app;
  }
  return null;
}
