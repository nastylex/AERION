import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

export interface GitHubUserProfile {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  profileUrl: string;
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

interface SessionEntry {
  accessToken: string;
  user: GitHubUserProfile;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __aerionOAuthPendingStates?: Map<string, PendingStateEntry>;
  __aerionOAuthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__aerionOAuthPendingStates ??= new Map());
const sessions = (globalStore.__aerionOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): { ok: true } | { ok: false; reason: string } {
  if (!incomingState) {
    return { ok: false, reason: 'Missing OAuth state parameter.' };
  }
  if (!cookieNonce) {
    return {
      ok: false,
      reason:
        'Browser blocked the OAuth cookie inside the preview frame. Open the standalone app tab to sign in.',
    };
  }
  const entry = pendingStates.get(incomingState);
  if (!entry) {
    return {
      ok: false,
      reason: 'OAuth state expired or already used. Please try signing in again.',
    };
  }
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) {
    return { ok: false, reason: 'OAuth state expired. Please try signing in again.' };
  }

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);

  return valid
    ? { ok: true }
    : { ok: false, reason: 'Invalid OAuth state signature.' };
}

export function saveSession(
  sessionId: string,
  accessToken: string,
  user: GitHubUserProfile,
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    accessToken,
    user,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeStatusText = success
    ? 'GitHub authentication verified. You can close this window.'
    : (errorMessage || 'GitHub authentication failed.').replace(/[<>&"]/g, '');

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>AERION GitHub Authentication</title>
    <style>
      body { background: #07080d; color: #f8fafc; font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      p { font-size: 14px; letter-spacing: 0.01em; color: #cbd5e1; max-width: 420px; line-height: 1.5; margin: 0; }
      button { background: #ffffff; color: #090b12; border: 0; border-radius: 6px; padding: 10px 18px; font-size: 13px; font-weight: 600; cursor: pointer; }
    </style>
  </head>
  <body>
    <p>${safeStatusText}</p>
    <button type="button" onclick="window.close()">Close Window</button>
    <script>
      (function () {
        var msg = ${safeJson};
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var ch = new BroadcastChannel('aerion_oauth');
            ch.postMessage(msg);
            ch.close();
          }
        } catch (e) {}

        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else if (msg.type === 'OAUTH_AUTH_SUCCESS') {
          if (window.name === 'oauth_popup' || window.history.length <= 3) {
            window.close();
          } else {
            window.location.href = '/';
          }
        }
      })();
    </script>
  </body>
</html>`;
}
