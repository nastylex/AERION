import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  createSessionToken,
  deleteSession,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  type GitHubUserProfile,
} from './oauthHelpers.ts';
import {
  applyApplicationDecision,
  checkGitHubIssueCommentsForDecision,
  createApplicationRecord,
  findApplicationByIssueNumber,
  getAdminUsername,
  getAllApplications,
  getApplicationById,
  getApplicationsByUser,
  resolveAdminRepo,
  type TeamChoice,
} from './applicationStore.ts';
import {
  getGitHubAppDiagnostics,
  isGitHubAppConfigured,
  verifyAllGitHubSecrets,
} from './githubAppAuth.ts';
import {
  fetchPublicGitHubUser,
  isValidGitHubUsername,
  normalizeGitHubUsername,
  searchPublicGitHubUsers,
} from './githubPublicFetcher.ts';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';
const GITHUB_SCOPE = 'read:user';

const app = express();
app.set('trust proxy', 1);
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

function getCleanEnv(name: string): string {
  let val = process.env[name]?.trim() || '';
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/github/search', async (req, res) => {
  const rawQuery = typeof req.query['q'] === 'string' ? req.query['q'] : '';
  const query = rawQuery.trim();
  if (!query) {
    res.json({ users: [], rateLimited: false });
    return;
  }

  const { users, rateLimited } = await searchPublicGitHubUsers(query);
  if (rateLimited && users.length === 0) {
    res.status(429).json({
      users: [],
      rateLimited: true,
      error: 'GitHub public search rate limit reached on server.',
    });
    return;
  }

  res.json({ users, rateLimited });
});

app.get('/api/github/user/:username', async (req, res) => {
  const normalized = normalizeGitHubUsername(req.params.username || '');
  if (!isValidGitHubUsername(normalized)) {
    res.status(400).json({ error: 'Invalid GitHub username format.' });
    return;
  }

  const { user, rateLimited } = await fetchPublicGitHubUser(normalized);
  if (rateLimited && !user) {
    res.status(429).json({
      rateLimited: true,
      error: 'GitHub public API rate limit reached on server.',
    });
    return;
  }
  if (!user) {
    res.status(404).json({ error: `GitHub user @${normalized} was not found.` });
    return;
  }

  res.json({ user });
});

app.post('/api/profile/select', async (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const rawUsername =
    typeof req.body?.username === 'string' ? req.body.username : '';
  const normalized = normalizeGitHubUsername(rawUsername);
  if (!isValidGitHubUsername(normalized)) {
    res.status(400).json({ error: 'Please enter a valid GitHub username.' });
    return;
  }

  const { user, rateLimited } = await fetchPublicGitHubUser(normalized);
  if (!user && !rateLimited) {
    res.status(404).json({ error: `GitHub user @${normalized} was not found.` });
    return;
  }

  const profile: GitHubUserProfile = user ?? {
    id: 0,
    login: normalized,
    name: null,
    avatarUrl: `https://github.com/${encodeURIComponent(normalized)}.png`,
    profileUrl: `https://github.com/${encodeURIComponent(normalized)}`,
  };

  const sessionToken = createSessionToken('', profile, 'public_lookup');
  res.cookie(SESSION_COOKIE_NAME, sessionToken, {
    ...BASE_COOKIE_OPTIONS,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  res.json({ user: profile });
});

app.post('/api/profile/clear', (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sessionCookie);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.get('/api/auth/url', (req, res) => {
  const clientId = getCleanEnv('GITHUB_CLIENT_ID');
  const clientSecret = getCleanEnv('GITHUB_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error:
        'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in environment settings.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(req, '/auth/callback'),
    response_type: 'code',
    scope: GITHUB_SCOPE,
    state,
  });
  res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(
  ['/auth/callback', '/auth/callback/', '/api/auth/callback', '/api/auth/callback/'],
  async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const errorDescription =
      typeof req.query['error_description'] === 'string'
        ? req.query['error_description']
        : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const setupAction =
      typeof req.query['setup_action'] === 'string' ? req.query['setup_action'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    if (setupAction && !code && !error) {
      res.redirect('/');
      return;
    }

    if (error || !code) {
      const msg = error
        ? errorDescription || error
        : !state
          ? 'Open the AERION portal and click "Sign in with GitHub" instead of visiting /auth/callback directly.'
          : 'Missing GitHub authorization code';
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, msg));
      return;
    }

    const stateCheck = consumeOAuthState(state, stateNonce);
    if (!stateCheck.ok) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, stateCheck.reason));
      return;
    }

    try {
      const clientId = getCleanEnv('GITHUB_CLIENT_ID');
      const clientSecret = getCleanEnv('GITHUB_CLIENT_SECRET');
      const callbackPath = req.path.startsWith('/api/auth/callback')
        ? '/api/auth/callback'
        : '/auth/callback';

      const tokenResp = await fetch(GITHUB_TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'AERION-Foundation-Portal',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: getRedirectUri(req, callbackPath),
        }),
      });

    const rawTokenText = await tokenResp.text();
    let tokenData: {
      access_token?: string;
      error?: string;
      error_description?: string;
    } = {};
    try {
      tokenData = JSON.parse(rawTokenText) as typeof tokenData;
    } catch {
      throw new Error(`Unexpected GitHub token response (${tokenResp.status})`);
    }

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description ||
          tokenData.error ||
          `GitHub token exchange failed (${tokenResp.status})`,
      );
    }

    const userResp = await fetch(GITHUB_USER_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${tokenData.access_token}`,
        'User-Agent': 'AERION-Foundation-Portal',
      },
    });
    if (!userResp.ok) {
      throw new Error(`Failed to fetch GitHub profile (${userResp.status})`);
    }
    const ghUser = (await userResp.json()) as {
      id: number;
      login: string;
      name: string | null;
      avatar_url: string;
      html_url: string;
    };

    const profile: GitHubUserProfile = {
      id: ghUser.id,
      login: ghUser.login,
      name: ghUser.name,
      avatarUrl: ghUser.avatar_url,
      profileUrl: ghUser.html_url,
    };

    const sessionToken = createSessionToken(tokenData.access_token, profile);
    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'GitHub authentication failed';
    console.error('GitHub OAuth callback error:', message);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, message));
  }
});

app.get('/api/auth/status', async (req, res) => {
  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sessionCookie);
  const clientId = getCleanEnv('GITHUB_CLIENT_ID');
  const configured = Boolean(clientId && getCleanEnv('GITHUB_CLIENT_SECRET'));
  const appDiag = await getGitHubAppDiagnostics();
  const appMeta = appDiag.info;
  const adminRepo = resolveAdminRepo();
  const verification =
    req.query['verify'] === '1' ? await verifyAllGitHubSecrets(adminRepo) : undefined;
  res.json({
    connected: Boolean(session),
    configured,
    authMethod: session?.authMethod ?? null,
    user: session?.user ?? null,
    isAdmin:
      session && session.authMethod === 'oauth'
        ? session.user.login.toLowerCase() === getAdminUsername()
        : false,
    adminRepo: adminRepo?.fullRepo || 'nastylex/AERION',
    issueAutomationEnabled: isGitHubAppConfigured(),
    redirectUri: getRedirectUri(req, '/auth/callback'),
    clientIdPrefix: clientId ? `${clientId.slice(0, 8)}...` : null,
    appSettingsUrl: appMeta
      ? `https://github.com/settings/apps/${appMeta.slug}`
      : null,
    appName: appMeta?.name ?? null,
    appAuthError: appDiag.error,
    ...(verification ? { verification } : {}),
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sessionCookie);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.post('/api/applications', async (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sessionCookie);

  const body = req.body as {
    team?: string;
    department?: string;
    fullName?: string;
    skills?: string;
    motivation?: string;
    githubUsername?: string;
  };

  let applicantUser: GitHubUserProfile | null = session?.user ?? null;
  if (!applicantUser && typeof body.githubUsername === 'string') {
    const normalized = normalizeGitHubUsername(body.githubUsername);
    if (isValidGitHubUsername(normalized)) {
      const { user, rateLimited } = await fetchPublicGitHubUser(normalized);
      if (user) {
        applicantUser = user;
      } else if (rateLimited) {
        applicantUser = {
          id: 0,
          login: normalized,
          name: null,
          avatarUrl: `https://github.com/${encodeURIComponent(normalized)}.png`,
          profileUrl: `https://github.com/${encodeURIComponent(normalized)}`,
        };
      }
    }
  }

  if (!applicantUser) {
    res.status(401).json({
      error: 'Please look up and select a valid GitHub username before submitting an application.',
    });
    return;
  }

  const team: TeamChoice | null =
    body.team === 'RED' || body.team === 'BLUE' ? body.team : null;
  const department = typeof body.department === 'string' ? body.department.trim() : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const skills = typeof body.skills === 'string' ? body.skills.trim() : '';
  const motivation = typeof body.motivation === 'string' ? body.motivation.trim() : '';

  if (!team || !department || !fullName || !skills || !motivation) {
    res.status(400).json({ error: 'All application fields are required.' });
    return;
  }

  try {
    const application = await createApplicationRecord({
      githubUsername: applicantUser.login,
      githubAvatarUrl: applicantUser.avatarUrl,
      githubProfileUrl: applicantUser.profileUrl,
      fullName: fullName.slice(0, 120),
      team,
      department: department.slice(0, 120),
      skills: skills.slice(0, 1000),
      motivation: motivation.slice(0, 2000),
    });
    res.status(201).json({ application });
  } catch (err) {
    console.error('Failed to create application:', err);
    res.status(500).json({ error: 'Failed to submit application.' });
  }
});

app.get('/api/applications/mine', async (req, res) => {
  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sessionCookie);
  if (!session) {
    res.json({ applications: [] });
    return;
  }
  const apps = await getApplicationsByUser(session.user.login);
  res.json({ applications: apps });
});

app.post('/api/applications/:id/sync', async (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sessionCookie);
  if (!session) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const appRecord = await getApplicationById(req.params.id);
  if (!appRecord) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }
  if (
    appRecord.githubUsername.toLowerCase() !== session.user.login.toLowerCase() &&
    session.user.login.toLowerCase() !== getAdminUsername()
  ) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const updated = await checkGitHubIssueCommentsForDecision(appRecord);
  res.json({ application: updated });
});

app.get('/api/admin/applications', async (req, res) => {
  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sessionCookie);
  if (
    !session ||
    session.authMethod !== 'oauth' ||
    session.user.login.toLowerCase() !== getAdminUsername()
  ) {
    res.status(403).json({ error: 'Admin authorization required (@nastylex)' });
    return;
  }
  const apps = await getAllApplications();
  res.json({ applications: apps });
});

app.post('/api/admin/applications/:id/decision', async (req, res) => {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sessionCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sessionCookie);
  if (
    !session ||
    session.authMethod !== 'oauth' ||
    session.user.login.toLowerCase() !== getAdminUsername()
  ) {
    res.status(403).json({ error: 'Admin authorization required (@nastylex)' });
    return;
  }

  const command = req.body?.command;
  if (command !== '/approve' && command !== '/reject') {
    res.status(400).json({ error: 'Command must be /approve or /reject' });
    return;
  }

  try {
    const updated = await applyApplicationDecision(
      req.params.id,
      command,
      session.user.login,
      true,
    );
    res.json({ application: updated });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Not found' });
  }
});

app.post('/api/github/webhook', async (req, res) => {
  const secret = getCleanEnv('GITHUB_WEBHOOK_SECRET');
  if (secret) {
    const sig = req.headers['x-hub-signature-256'];
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
    if (typeof sig !== 'string' || !rawBody) {
      res.status(401).json({ error: 'Missing signature' });
      return;
    }
    const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }
  }

  const event = req.headers['x-github-event'];
  if (event === 'issue_comment' && req.body?.action === 'created') {
    const issueNumber = req.body?.issue?.number as number | undefined;
    const commentBody = ((req.body?.comment?.body as string | undefined) || '').trim();
    const commenter = ((req.body?.comment?.user?.login as string | undefined) || '').toLowerCase();

    if (issueNumber && commenter === getAdminUsername()) {
      const appRecord = await findApplicationByIssueNumber(issueNumber);
      if (appRecord) {
        if (commentBody.startsWith('/approve')) {
          await applyApplicationDecision(appRecord.id, '/approve', commenter, false);
        } else if (commentBody.startsWith('/reject')) {
          await applyApplicationDecision(appRecord.id, '/reject', commenter, false);
        }
      }
    }
  }

  res.json({ ok: true });
});

export default app;
