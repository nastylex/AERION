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
};

const applications = (globalStore.__aerionApplications ??= new Map<string, TeamApplication>());

const DEFAULT_ADMIN_REPO = 'nastylex/AERION';
const DEFAULT_ADMIN_USERNAME = 'nastylex';

export function getAdminUsername(): string {
  return (process.env['GITHUB_ADMIN_USERNAME'] || DEFAULT_ADMIN_USERNAME).toLowerCase();
}

export function getTargetOrgForTeam(team: TeamChoice): string | null {
  const raw =
    team === 'RED'
      ? process.env['GITHUB_RED_ORG']
      : process.env['GITHUB_BLUE_ORG'];
  const trimmed = raw?.trim();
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

export async function createGitHubIssueForApplication(
  appRecord: TeamApplication,
): Promise<{ issueNumber: number; issueUrl: string } | null> {
  const repo = (process.env['GITHUB_ADMIN_REPO'] || DEFAULT_ADMIN_REPO).trim();
  if (!repo.includes('/')) {
    return null;
  }

  const [owner, repoName] = repo.split('/');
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

export async function postGitHubDecisionComment(
  issueNumber: number,
  command: '/approve' | '/reject',
  newStatus: ApplicationStatus,
  orgInvited: boolean,
  orgName: string | null,
): Promise<void> {
  const repo = (process.env['GITHUB_ADMIN_REPO'] || DEFAULT_ADMIN_REPO).trim();
  if (!repo.includes('/')) return;

  const [owner, repoName] = repo.split('/');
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
  const repo = (process.env['GITHUB_ADMIN_REPO'] || DEFAULT_ADMIN_REPO).trim();
  if (!repo.includes('/') || !appRecord.issueNumber) {
    return appRecord;
  }

  const [owner, repoName] = repo.split('/');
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
  const existing = applications.get(id);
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

export function getApplicationsByUser(githubUsername: string): TeamApplication[] {
  const target = githubUsername.toLowerCase();
  return Array.from(applications.values())
    .filter((app) => app.githubUsername.toLowerCase() === target)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getAllApplications(): TeamApplication[] {
  return Array.from(applications.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export function getApplicationById(id: string): TeamApplication | null {
  return applications.get(id) ?? null;
}

export function findApplicationByIssueNumber(issueNumber: number): TeamApplication | null {
  for (const app of applications.values()) {
    if (app.issueNumber === issueNumber) return app;
  }
  return null;
}
