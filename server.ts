import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSession,
  type GitHubUserProfile,
} from './server/oauthHelpers.ts';
import {
  applyApplicationDecision,
  checkGitHubIssueCommentsForDecision,
  createApplicationRecord,
  findApplicationByIssueNumber,
  getAdminUsername,
  getAllApplications,
  getApplicationById,
  getApplicationsByUser,
  type TeamChoice,
} from './server/applicationStore.ts';
import {
  getGitHubAppDiagnostics,
  isGitHubAppConfigured,
} from './server/githubAppAuth.ts';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_USER_URL = 'https://api.github.com/user';
const GITHUB_SCOPE = 'read:user';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({
  verify: (req, _res, buf) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
  },
}));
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
  path: '/auth/callback',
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

app.get('/api/auth/url', (_req, res) => {
  const clientId = getCleanEnv('GITHUB_CLIENT_ID');
  const clientSecret = getCleanEnv('GITHUB_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    res.status(400).json({
      error:
        'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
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
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: GITHUB_SCOPE,
    state,
  });
  res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error || !code) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Missing GitHub authorization code'));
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
        redirect_uri: getRedirectUri('/auth/callback'),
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

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSession(sessionId, tokenData.access_token, profile);
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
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
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  const clientId = process.env['GITHUB_CLIENT_ID']?.trim() || '';
  const configured = Boolean(
    clientId && process.env['GITHUB_CLIENT_SECRET']?.trim(),
  );
  const appDiag = await getGitHubAppDiagnostics();
  const appMeta = appDiag.info;
  res.json({
    connected: Boolean(session),
    configured,
    user: session?.user ?? null,
    isAdmin: session
      ? session.user.login.toLowerCase() === getAdminUsername()
      : false,
    adminRepo: process.env['GITHUB_ADMIN_REPO'] || 'nastylex/AERION',
    issueAutomationEnabled: isGitHubAppConfigured(),
    redirectUri: getRedirectUri('/auth/callback'),
    clientIdPrefix: clientId ? `${clientId.slice(0, 8)}...` : null,
    appSettingsUrl: appMeta
      ? `https://github.com/settings/apps/${appMeta.slug}`
      : null,
    appName: appMeta?.name ?? null,
    appAuthError: appDiag.error,
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.post('/api/applications', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Please sign in with GitHub before submitting an application.' });
    return;
  }

  const body = req.body as {
    team?: string;
    department?: string;
    fullName?: string;
    skills?: string;
    motivation?: string;
  };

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
      githubUsername: session.user.login,
      githubAvatarUrl: session.user.avatarUrl,
      githubProfileUrl: session.user.profileUrl,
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

app.get('/api/applications/mine', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.json({ applications: [] });
    return;
  }
  res.json({ applications: getApplicationsByUser(session.user.login) });
});

app.post('/api/applications/:id/sync', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const appRecord = getApplicationById(req.params.id);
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

app.get('/api/admin/applications', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session || session.user.login.toLowerCase() !== getAdminUsername()) {
    res.status(403).json({ error: 'Admin authorization required (@nastylex)' });
    return;
  }
  res.json({ applications: getAllApplications() });
});

app.post('/api/admin/applications/:id/decision', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session || session.user.login.toLowerCase() !== getAdminUsername()) {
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
  const secret = process.env['GITHUB_WEBHOOK_SECRET']?.trim();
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
      const appRecord = findApplicationByIssueNumber(issueNumber);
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

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`AERION Foundation server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
