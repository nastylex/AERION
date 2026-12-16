export interface PublicGitHubProfile {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  profileUrl: string;
  bio: string | null;
  publicRepos: number | null;
  followers: number | null;
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_SIZE = 500;
const GITHUB_USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

const globalStore = globalThis as typeof globalThis & {
  __aerionPublicUserCache?: Map<string, CacheEntry<PublicGitHubProfile | null>>;
  __aerionPublicSearchCache?: Map<string, CacheEntry<PublicGitHubProfile[]>>;
};

const userCache = (globalStore.__aerionPublicUserCache ??= new Map<
  string,
  CacheEntry<PublicGitHubProfile | null>
>());
const searchCache = (globalStore.__aerionPublicSearchCache ??= new Map<
  string,
  CacheEntry<PublicGitHubProfile[]>
>());

function setBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  const now = Date.now();
  for (const [k, entry] of map.entries()) {
    if (entry.expiresAt <= now) map.delete(k);
  }
  while (map.size >= MAX_CACHE_SIZE) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
  map.set(key, { expiresAt: now + CACHE_TTL_MS, value });
}

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    map.delete(key);
    return undefined;
  }
  return entry.value;
}

export function normalizeGitHubUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export function isValidGitHubUsername(username: string): boolean {
  return GITHUB_USERNAME_REGEX.test(username);
}

function getPublicGitHubHeaders(): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'AERION-Foundation-Portal',
  };
}

interface GitHubUserApiItem {
  id: number;
  login: string;
  name?: string | null;
  avatar_url: string;
  html_url: string;
  bio?: string | null;
  public_repos?: number;
  followers?: number;
  type?: string;
}

function mapGitHubUser(raw: GitHubUserApiItem): PublicGitHubProfile {
  return {
    id: raw.id,
    login: raw.login,
    name: raw.name ?? null,
    avatarUrl: raw.avatar_url,
    profileUrl: raw.html_url,
    bio: raw.bio ?? null,
    publicRepos: typeof raw.public_repos === 'number' ? raw.public_repos : null,
    followers: typeof raw.followers === 'number' ? raw.followers : null,
  };
}

export async function fetchPublicGitHubUser(rawUsername: string): Promise<{
  user: PublicGitHubProfile | null;
  rateLimited: boolean;
}> {
  const username = normalizeGitHubUsername(rawUsername);
  if (!isValidGitHubUsername(username)) {
    return { user: null, rateLimited: false };
  }

  const cacheKey = username.toLowerCase();
  const cached = getCached(userCache, cacheKey);
  if (cached !== undefined) {
    return { user: cached, rateLimited: false };
  }

  try {
    const resp = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}`,
      { headers: getPublicGitHubHeaders() },
    );

    if (resp.status === 404) {
      setBoundedCache(userCache, cacheKey, null);
      return { user: null, rateLimited: false };
    }

    if (resp.status === 403 || resp.status === 429) {
      return { user: null, rateLimited: true };
    }

    if (!resp.ok) {
      return { user: null, rateLimited: false };
    }

    const data = (await resp.json()) as GitHubUserApiItem;
    if (!data?.login) {
      return { user: null, rateLimited: false };
    }

    const mapped = mapGitHubUser(data);
    setBoundedCache(userCache, cacheKey, mapped);
    return { user: mapped, rateLimited: false };
  } catch {
    return { user: null, rateLimited: false };
  }
}

export async function searchPublicGitHubUsers(rawQuery: string): Promise<{
  users: PublicGitHubProfile[];
  rateLimited: boolean;
}> {
  const query = normalizeGitHubUsername(rawQuery).slice(0, 64);
  if (!query) {
    return { users: [], rateLimited: false };
  }

  const cacheKey = query.toLowerCase();
  const cached = getCached(searchCache, cacheKey);
  if (cached !== undefined) {
    return { users: cached, rateLimited: false };
  }

  const results: PublicGitHubProfile[] = [];
  const seen = new Set<string>();
  let rateLimited = false;

  const exactPromise = isValidGitHubUsername(query)
    ? fetchPublicGitHubUser(query)
    : Promise.resolve({ user: null, rateLimited: false });

  const searchPromise = (async (): Promise<{
    items: PublicGitHubProfile[];
    rateLimited: boolean;
  }> => {
    try {
      const resp = await fetch(
        `https://api.github.com/search/users?q=${encodeURIComponent(query)}&per_page=6`,
        { headers: getPublicGitHubHeaders() },
      );
      if (resp.status === 403 || resp.status === 429) {
        return { items: [], rateLimited: true };
      }
      if (!resp.ok) {
        return { items: [], rateLimited: false };
      }
      const data = (await resp.json()) as { items?: GitHubUserApiItem[] };
      return {
        items: (data.items || []).filter((u) => u?.login).map(mapGitHubUser),
        rateLimited: false,
      };
    } catch {
      return { items: [], rateLimited: false };
    }
  })();

  const [exactRes, searchRes] = await Promise.all([exactPromise, searchPromise]);
  if (exactRes.rateLimited || searchRes.rateLimited) {
    rateLimited = true;
  }

  if (exactRes.user) {
    seen.add(exactRes.user.login.toLowerCase());
    results.push(exactRes.user);
  }

  for (const item of searchRes.items) {
    const key = item.login.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(item);
  }

  if (!rateLimited) {
    setBoundedCache(searchCache, cacheKey, results);
  }

  return { users: results, rateLimited };
}
