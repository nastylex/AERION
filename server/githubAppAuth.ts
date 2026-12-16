import crypto from 'node:crypto';

interface CachedInstallationToken {
  token: string;
  expiresAtMs: number;
}

const globalStore = globalThis as typeof globalThis & {
  __aerionGitHubAppTokenCache?: Map<number, CachedInstallationToken>;
  __aerionGitHubInstallationIds?: Map<string, number>;
};

const tokenCache = (globalStore.__aerionGitHubAppTokenCache ??= new Map());
const installationIdCache = (globalStore.__aerionGitHubInstallationIds ??= new Map());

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

function getNormalizedPrivateKey(): string | null {
  let raw = cleanEnv('GITHUB_APP_PRIVATE_KEY');
  if (!raw) return null;

  raw = raw.replace(/\\n/g, '\n').replace(/\r\n/g, '\n');

  if (!raw.includes('-----BEGIN')) {
    try {
      const decoded = Buffer.from(raw.replace(/\s+/g, ''), 'base64').toString('utf8');
      if (decoded.includes('-----BEGIN') && decoded.includes('PRIVATE KEY-----')) {
        raw = decoded.replace(/\r\n/g, '\n');
      }
    } catch {
      // Fall through to raw PEM check
    }
  }

  const match = raw.match(
    /(-----BEGIN [A-Z0-9 ]+PRIVATE KEY-----)([\s\S]+?)(-----END [A-Z0-9 ]+PRIVATE KEY-----)/,
  );
  if (match) {
    const header = match[1].trim();
    const base64Body = match[2].replace(/\s+/g, '');
    const footer = match[3].trim();
    const wrapped = base64Body.match(/.{1,64}/g)?.join('\n') || base64Body;
    return `${header}\n${wrapped}\n${footer}\n`;
  }

  return raw;
}

export function isGitHubAppConfigured(): boolean {
  const appId = cleanEnv('GITHUB_APP_ID');
  const privateKey = getNormalizedPrivateKey();
  return Boolean(appId && privateKey);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function createGitHubAppJwt(): string {
  const appId = cleanEnv('GITHUB_APP_ID');
  const privateKey = getNormalizedPrivateKey();
  if (!appId || !privateKey) {
    throw new Error('GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY must be configured.');
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iat: nowSeconds - 60,
      exp: nowSeconds + 9 * 60,
      iss: appId,
    }),
  );

  const signingInput = `${header}.${payload}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(signingInput)
    .end()
    .sign(privateKey, 'base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  return `${signingInput}.${signature}`;
}

function getAppJwtHeaders(jwt: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${jwt}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'AERION-Foundation-Portal',
  };
}

async function resolveRepoInstallationId(
  owner: string,
  repo: string,
): Promise<number | null> {
  const cacheKey = `repo:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = installationIdCache.get(cacheKey);
  if (cached) return cached;

  const jwt = createGitHubAppJwt();
  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/installation`,
    { headers: getAppJwtHeaders(jwt) },
  );

  if (response.ok) {
    const data = (await response.json()) as { id?: number };
    if (data.id) {
      installationIdCache.set(cacheKey, data.id);
      return data.id;
    }
  } else {
    console.warn(`Failed to resolve GitHub App installation for ${owner}/${repo} (${response.status})`);
  }

  const explicitId = Number(cleanEnv('GITHUB_APP_INSTALLATION_ID'));
  if (Number.isInteger(explicitId) && explicitId > 0) {
    return explicitId;
  }

  return null;
}

async function resolveOrgInstallationId(org: string): Promise<number | null> {
  const cacheKey = `org:${org.toLowerCase()}`;
  const cached = installationIdCache.get(cacheKey);
  if (cached) return cached;

  const jwt = createGitHubAppJwt();
  const response = await fetch(
    `https://api.github.com/orgs/${encodeURIComponent(org)}/installation`,
    { headers: getAppJwtHeaders(jwt) },
  );

  if (!response.ok) {
    console.warn(`Failed to resolve GitHub App installation for org ${org} (${response.status})`);
    return null;
  }

  const data = (await response.json()) as { id?: number };
  if (!data.id) return null;
  installationIdCache.set(cacheKey, data.id);
  return data.id;
}

async function getInstallationAccessToken(
  installationId: number,
): Promise<string | null> {
  const cached = tokenCache.get(installationId);
  if (cached && cached.expiresAtMs - Date.now() > 2 * 60 * 1000) {
    return cached.token;
  }

  const jwt = createGitHubAppJwt();
  const response = await fetch(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: 'POST',
      headers: getAppJwtHeaders(jwt),
    },
  );

  if (!response.ok) {
    console.warn(`Failed to mint GitHub App installation token (${response.status})`);
    return null;
  }

  const data = (await response.json()) as {
    token?: string;
    expires_at?: string;
  };
  if (!data.token) return null;

  const expiresAtMs = data.expires_at
    ? Date.parse(data.expires_at)
    : Date.now() + 55 * 60 * 1000;

  tokenCache.set(installationId, {
    token: data.token,
    expiresAtMs,
  });

  return data.token;
}

export async function getRepoInstallationToken(
  owner: string,
  repo: string,
): Promise<string | null> {
  if (!isGitHubAppConfigured()) return null;
  try {
    const installationId = await resolveRepoInstallationId(owner, repo);
    if (!installationId) return null;
    return await getInstallationAccessToken(installationId);
  } catch (err) {
    console.warn('GitHub App repo token error:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function getOrgInstallationToken(org: string): Promise<string | null> {
  if (!isGitHubAppConfigured()) return null;
  try {
    const installationId = await resolveOrgInstallationId(org);
    if (!installationId) return null;
    return await getInstallationAccessToken(installationId);
  } catch (err) {
    console.warn('GitHub App org token error:', err instanceof Error ? err.message : err);
    return null;
  }
}

export interface GitHubAppPublicInfo {
  id: number;
  name: string;
  slug: string;
  htmlUrl: string;
  clientId?: string;
  events?: string[];
  permissions?: Record<string, string>;
}

export interface GitHubAppDiagnosticResult {
  info: GitHubAppPublicInfo | null;
  error: string | null;
}

const appInfoCache = globalThis as typeof globalThis & {
  __aerionGitHubAppDiag?: GitHubAppDiagnosticResult;
};

export async function getGitHubAppMetadata(): Promise<GitHubAppPublicInfo | null> {
  const diag = await getGitHubAppDiagnostics();
  return diag.info;
}

export async function getGitHubAppDiagnostics(): Promise<GitHubAppDiagnosticResult> {
  if (!isGitHubAppConfigured()) {
    return { info: null, error: 'GITHUB_APP_ID or GITHUB_APP_PRIVATE_KEY missing' };
  }
  if (appInfoCache.__aerionGitHubAppDiag?.info) {
    return appInfoCache.__aerionGitHubAppDiag;
  }
  try {
    const jwt = createGitHubAppJwt();
    const resp = await fetch('https://api.github.com/app', {
      headers: getAppJwtHeaders(jwt),
    });
    if (!resp.ok) {
      const msg = `GitHub /app check failed (${resp.status})`;
      return { info: null, error: msg };
    }
    const data = (await resp.json()) as {
      id?: number;
      name?: string;
      slug?: string;
      html_url?: string;
      client_id?: string;
      events?: string[];
      permissions?: Record<string, string>;
    };
    if (!data.slug || !data.name || !data.id) {
      return { info: null, error: 'Invalid /app response from GitHub' };
    }
    const result: GitHubAppDiagnosticResult = {
      info: {
        id: data.id,
        name: data.name,
        slug: data.slug,
        htmlUrl: data.html_url || `https://github.com/apps/${data.slug}`,
        clientId: data.client_id,
        events: data.events || [],
        permissions: data.permissions || {},
      },
      error: null,
    };
    appInfoCache.__aerionGitHubAppDiag = result;
    return result;
  } catch (err) {
    return {
      info: null,
      error: err instanceof Error ? err.message : 'App JWT signing failed',
    };
  }
}

export interface GitHubSecretsVerification {
  clientId: { configured: boolean; matchesApp: boolean | null };
  clientSecret: { configured: boolean; valid: boolean | null; status: number | null };
  appIdAndKey: {
    configured: boolean;
    valid: boolean;
    appIdMatches: boolean | null;
    issueCommentEventSubscribed: boolean | null;
    error: string | null;
  };
  adminRepo: {
    configured: boolean;
    hasOwnerPrefix: boolean;
    installationOk: boolean;
    tokenMintOk: boolean;
    repoAccessOk: boolean;
    issuesEnabled: boolean | null;
    issuesWritePermission: boolean | null;
    resolvedInstallationId: number | null;
    error: string | null;
  };
  installationIdEnv: {
    configured: boolean;
    validInt: boolean;
    tokenMintOk: boolean | null;
    matchesAdminRepoInstallation: boolean | null;
    status: number | null;
  };
  redOrg: {
    configured: boolean;
    installationOk: boolean | null;
    tokenMintOk: boolean | null;
    membersWritePermission: boolean | null;
    status: number | null;
  };
  blueOrg: {
    configured: boolean;
    installationOk: boolean | null;
    tokenMintOk: boolean | null;
    membersWritePermission: boolean | null;
    status: number | null;
  };
  webhookSecret: {
    configured: boolean;
    strongLength: boolean;
  };
}

async function verifyOrgSecret(
  orgName: string,
  jwt: string | null,
): Promise<{
  configured: boolean;
  installationOk: boolean | null;
  tokenMintOk: boolean | null;
  membersWritePermission: boolean | null;
  status: number | null;
}> {
  if (!orgName) {
    return {
      configured: false,
      installationOk: null,
      tokenMintOk: null,
      membersWritePermission: null,
      status: null,
    };
  }
  if (!jwt) {
    return {
      configured: true,
      installationOk: false,
      tokenMintOk: false,
      membersWritePermission: null,
      status: null,
    };
  }

  try {
    const instResp = await fetch(
      `https://api.github.com/orgs/${encodeURIComponent(orgName)}/installation`,
      { headers: getAppJwtHeaders(jwt) },
    );
    if (!instResp.ok) {
      return {
        configured: true,
        installationOk: false,
        tokenMintOk: false,
        membersWritePermission: null,
        status: instResp.status,
      };
    }
    const instData = (await instResp.json()) as {
      id?: number;
      permissions?: Record<string, string>;
    };
    const token = instData.id ? await getInstallationAccessToken(instData.id) : null;
    return {
      configured: true,
      installationOk: true,
      tokenMintOk: Boolean(token),
      membersWritePermission: instData.permissions?.['members'] === 'write',
      status: instResp.status,
    };
  } catch {
    return {
      configured: true,
      installationOk: false,
      tokenMintOk: false,
      membersWritePermission: null,
      status: null,
    };
  }
}

export async function verifyAllGitHubSecrets(
  adminRepo: { owner: string; repoName: string; fullRepo: string } | null,
): Promise<GitHubSecretsVerification> {
  const clientId = cleanEnv('GITHUB_CLIENT_ID');
  const clientSecret = cleanEnv('GITHUB_CLIENT_SECRET');
  const appIdStr = cleanEnv('GITHUB_APP_ID');
  const rawAdminRepo = cleanEnv('GITHUB_ADMIN_REPO');
  const explicitInstStr = cleanEnv('GITHUB_APP_INSTALLATION_ID');
  const redOrg = cleanEnv('GITHUB_RED_ORG');
  const blueOrg = cleanEnv('GITHUB_BLUE_ORG');
  const webhookSecret = cleanEnv('GITHUB_WEBHOOK_SECRET');

  const appDiag = await getGitHubAppDiagnostics();
  let jwt: string | null = null;
  try {
    if (isGitHubAppConfigured()) {
      jwt = createGitHubAppJwt();
    }
  } catch {
    jwt = null;
  }

  let clientSecretValid: boolean | null = null;
  let clientSecretStatus: number | null = null;
  if (clientId && clientSecret) {
    try {
      const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
      const tokenCheckResp = await fetch(
        `https://api.github.com/applications/${encodeURIComponent(clientId)}/token`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Basic ${basic}`,
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'AERION-Foundation-Portal',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ access_token: 'gho_aerion_secret_check_probe' }),
        },
      );
      clientSecretStatus = tokenCheckResp.status;
      clientSecretValid = tokenCheckResp.status === 404 || tokenCheckResp.status === 200;
    } catch {
      clientSecretValid = null;
    }
  }

  let repoInstId: number | null = null;
  let repoInstOk = false;
  let repoTokenOk = false;
  let repoAccessOk = false;
  let issuesEnabled: boolean | null = null;
  let issuesWritePermission: boolean | null = null;
  let repoError: string | null = null;

  if (adminRepo && jwt) {
    try {
      const instResp = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(adminRepo.owner)}/${encodeURIComponent(adminRepo.repoName)}/installation`,
        { headers: getAppJwtHeaders(jwt) },
      );
      if (instResp.ok) {
        const instData = (await instResp.json()) as {
          id?: number;
          permissions?: Record<string, string>;
        };
        repoInstId = instData.id ?? null;
        repoInstOk = Boolean(repoInstId);
        issuesWritePermission = instData.permissions?.['issues'] === 'write';
        if (repoInstId) {
          const token = await getInstallationAccessToken(repoInstId);
          repoTokenOk = Boolean(token);
          if (token) {
            const repoResp = await fetch(
              `https://api.github.com/repos/${encodeURIComponent(adminRepo.owner)}/${encodeURIComponent(adminRepo.repoName)}`,
              {
                headers: {
                  Accept: 'application/vnd.github+json',
                  Authorization: `Bearer ${token}`,
                  'X-GitHub-Api-Version': '2022-11-28',
                  'User-Agent': 'AERION-Foundation-Portal',
                },
              },
            );
            repoAccessOk = repoResp.ok;
            if (repoResp.ok) {
              const repoJson = (await repoResp.json()) as { has_issues?: boolean };
              issuesEnabled = Boolean(repoJson.has_issues);
            } else {
              repoError = `Repo API returned ${repoResp.status}`;
            }
          } else {
            repoError = 'Failed to mint installation token';
          }
        }
      } else {
        repoError = `Repo installation lookup failed (${instResp.status})`;
      }
    } catch (err) {
      repoError = err instanceof Error ? err.message : 'Repo check failed';
    }
  } else if (!adminRepo) {
    repoError = 'GITHUB_ADMIN_REPO missing or invalid';
  } else {
    repoError = 'GitHub App JWT unavailable';
  }

  const explicitInstNum = Number(explicitInstStr);
  const explicitValidInt =
    Boolean(explicitInstStr) && Number.isInteger(explicitInstNum) && explicitInstNum > 0;
  let explicitTokenMintOk: boolean | null = null;
  let explicitStatus: number | null = null;
  if (explicitValidInt && jwt) {
    try {
      const resp = await fetch(
        `https://api.github.com/app/installations/${explicitInstNum}/access_tokens`,
        {
          method: 'POST',
          headers: getAppJwtHeaders(jwt),
        },
      );
      explicitStatus = resp.status;
      explicitTokenMintOk = resp.ok;
    } catch {
      explicitTokenMintOk = false;
    }
  }

  const [redOrgResult, blueOrgResult] = await Promise.all([
    verifyOrgSecret(redOrg, jwt),
    verifyOrgSecret(blueOrg, jwt),
  ]);

  return {
    clientId: {
      configured: Boolean(clientId),
      matchesApp:
        clientId && appDiag.info?.clientId ? appDiag.info.clientId === clientId : null,
    },
    clientSecret: {
      configured: Boolean(clientSecret),
      valid: clientSecretValid,
      status: clientSecretStatus,
    },
    appIdAndKey: {
      configured: isGitHubAppConfigured(),
      valid: Boolean(appDiag.info),
      appIdMatches:
        appIdStr && appDiag.info?.id ? String(appDiag.info.id) === appIdStr : null,
      issueCommentEventSubscribed: appDiag.info?.events
        ? appDiag.info.events.includes('issue_comment')
        : null,
      error: appDiag.error,
    },
    adminRepo: {
      configured: Boolean(rawAdminRepo),
      hasOwnerPrefix: rawAdminRepo.includes('/'),
      installationOk: repoInstOk,
      tokenMintOk: repoTokenOk,
      repoAccessOk,
      issuesEnabled,
      issuesWritePermission,
      resolvedInstallationId: repoInstId,
      error: repoError,
    },
    installationIdEnv: {
      configured: Boolean(explicitInstStr),
      validInt: explicitValidInt,
      tokenMintOk: explicitTokenMintOk,
      matchesAdminRepoInstallation:
        explicitValidInt && repoInstId ? explicitInstNum === repoInstId : null,
      status: explicitStatus,
    },
    redOrg: redOrgResult,
    blueOrg: blueOrgResult,
    webhookSecret: {
      configured: Boolean(webhookSecret),
      strongLength: webhookSecret.length >= 16,
    },
  };
}

