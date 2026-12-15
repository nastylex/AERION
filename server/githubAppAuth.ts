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

function getNormalizedPrivateKey(): string | null {
  let raw = process.env['GITHUB_APP_PRIVATE_KEY']?.trim();
  if (!raw) return null;

  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    raw = raw.slice(1, -1).trim();
  }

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
  const appId = process.env['GITHUB_APP_ID']?.trim();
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
  const appId = process.env['GITHUB_APP_ID']?.trim();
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
  const explicitId = Number(process.env['GITHUB_APP_INSTALLATION_ID']?.trim());
  if (Number.isInteger(explicitId) && explicitId > 0) {
    return explicitId;
  }

  const cacheKey = `repo:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = installationIdCache.get(cacheKey);
  if (cached) return cached;

  const jwt = createGitHubAppJwt();
  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/installation`,
    { headers: getAppJwtHeaders(jwt) },
  );

  if (!response.ok) {
    console.warn(`Failed to resolve GitHub App installation for ${owner}/${repo} (${response.status})`);
    return null;
  }

  const data = (await response.json()) as { id?: number };
  if (!data.id) return null;
  installationIdCache.set(cacheKey, data.id);
  return data.id;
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
  name: string;
  slug: string;
  htmlUrl: string;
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
      name?: string;
      slug?: string;
      html_url?: string;
    };
    if (!data.slug || !data.name) {
      return { info: null, error: 'Invalid /app response from GitHub' };
    }
    const result: GitHubAppDiagnosticResult = {
      info: {
        name: data.name,
        slug: data.slug,
        htmlUrl: data.html_url || `https://github.com/apps/${data.slug}`,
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
