import crypto from 'node:crypto';
import type { Request } from 'express';

const STATE_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TRACKED_TOKENS = 2000;

export interface GitHubUserProfile {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  profileUrl: string;
  bio?: string | null;
  publicRepos?: number | null;
  followers?: number | null;
}

export type SessionAuthMethod = 'oauth' | 'public_lookup';

interface SessionEntry {
  sid: string;
  accessToken: string;
  authMethod: SessionAuthMethod;
  user: GitHubUserProfile;
  expiresAt: number;
}

interface SignedStatePayload {
  jti: string;
  nonceHash: string;
  exp: number;
}

interface EncryptedSessionPayload {
  sid: string;
  accessToken: string;
  authMethod?: SessionAuthMethod;
  user: GitHubUserProfile;
  exp: number;
}

const globalStore = globalThis as typeof globalThis & {
  __aerionEphemeralSecret?: string;
  __aerionUsedStateIds?: Map<string, number>;
  __aerionRevokedSids?: Map<string, number>;
};

const usedStateIds = (globalStore.__aerionUsedStateIds ??= new Map());
const revokedSids = (globalStore.__aerionRevokedSids ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

function cleanEnv(name: string): string {
  let val = process.env[name]?.trim() || '';
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function getBaseSigningSecret(): string {
  const configured =
    cleanEnv('SESSION_SECRET') || cleanEnv('GITHUB_CLIENT_SECRET');
  if (configured) {
    return configured;
  }
  if (!globalStore.__aerionEphemeralSecret) {
    globalStore.__aerionEphemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalStore.__aerionEphemeralSecret;
}

function getStateHmacKey(): Buffer {
  return crypto
    .createHmac('sha256', getBaseSigningSecret())
    .update('aerion:oauth-state:v1')
    .digest();
}

function getSessionEncKey(): Buffer {
  return crypto
    .createHmac('sha256', getBaseSigningSecret())
    .update('aerion:session-enc:v1')
    .digest();
}

function getRequestHost(req?: Request): string | null {
  if (!req) return null;
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost =
    (typeof forwardedHost === 'string'
      ? forwardedHost.split(',')[0].trim()
      : Array.isArray(forwardedHost)
        ? forwardedHost[0]?.trim()
        : undefined) || req.headers.host?.trim();
  if (!rawHost || !/^[a-z0-9.-]+(:\d+)?$/i.test(rawHost)) {
    return null;
  }
  return rawHost;
}

function getRequestOrigin(req?: Request): string | null {
  if (!req) return null;
  const host = getRequestHost(req);
  if (!host) return null;
  const forwardedProto = req.headers['x-forwarded-proto'];
  const rawProto =
    typeof forwardedProto === 'string'
      ? forwardedProto.split(',')[0].trim()
      : Array.isArray(forwardedProto)
        ? forwardedProto[0]?.trim()
        : undefined;
  const proto =
    rawProto === 'http' || rawProto === 'https'
      ? rawProto
      : host.startsWith('localhost') || host.startsWith('127.0.0.1')
        ? 'http'
        : 'https';
  return `${proto}://${host}`;
}

export function getAppUrl(req?: Request): string {
  const configured = cleanEnv('APP_URL');
  if (configured && configured !== 'MY_APP_URL') {
    try {
      return new URL(configured).origin;
    } catch {
      return configured.replace(/\/+$/, '');
    }
  }

  const reqOrigin = getRequestOrigin(req);
  if (reqOrigin) {
    return reqOrigin;
  }

  const vercelHost =
    cleanEnv('VERCEL_PROJECT_PRODUCTION_URL') || cleanEnv('VERCEL_URL');
  if (vercelHost) {
    const cleanHost = vercelHost.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    return `https://${cleanHost}`;
  }

  return 'http://localhost:3000';
}

export function isAllowedRequestOrigin(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return false;

  let origin: string;
  try {
    origin = new URL(originHeader).origin;
  } catch {
    return false;
  }

  const allowed = new Set<string>();
  const configured = cleanEnv('APP_URL');
  if (configured && configured !== 'MY_APP_URL') {
    try {
      allowed.add(new URL(configured).origin);
    } catch {
      // Ignore invalid APP_URL
    }
  }

  const prodUrl = cleanEnv('VERCEL_PROJECT_PRODUCTION_URL');
  if (prodUrl) {
    allowed.add(`https://${prodUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`);
  }
  const branchUrl = cleanEnv('VERCEL_URL');
  if (branchUrl) {
    allowed.add(`https://${branchUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`);
  }

  const reqOrigin = getRequestOrigin(req);
  if (reqOrigin && (!configured || configured === 'MY_APP_URL' || process.env['VERCEL'] === '1')) {
    allowed.add(reqOrigin);
  }

  if (allowed.size === 0) {
    allowed.add('http://localhost:3000');
  }

  return allowed.has(origin);
}

export function getRedirectUri(req?: Request, callbackPath = '/auth/callback'): string {
  const explicit = cleanEnv('GITHUB_REDIRECT_URI');
  if (explicit) {
    return explicit;
  }
  return `${getAppUrl(req)}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function pruneExpiryMap(map: Map<string, number>, now: number): void {
  for (const [key, exp] of map.entries()) {
    if (exp <= now) map.delete(key);
  }
  while (map.size >= MAX_TRACKED_TOKENS) {
    const oldest = map.keys().next().value;
    if (!oldest) break;
    map.delete(oldest);
  }
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  pruneExpiryMap(usedStateIds, now);

  const jti = crypto.randomBytes(16).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const payload: SignedStatePayload = {
    jti,
    nonceHash: sha256Hex(nonce),
    exp: now + STATE_TTL_MS,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getStateHmacKey())
    .update(payloadB64)
    .digest('base64url');

  return { state: `${payloadB64}.${sigB64}`, nonce };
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

  const parts = incomingState.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { ok: false, reason: 'Malformed OAuth state parameter.' };
  }

  const [payloadB64, incomingSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getStateHmacKey())
    .update(payloadB64)
    .digest('base64url');

  const expectedSigBuf = Buffer.from(expectedSig, 'utf8');
  const incomingSigBuf = Buffer.from(incomingSig, 'utf8');
  if (
    expectedSigBuf.length !== incomingSigBuf.length ||
    !crypto.timingSafeEqual(expectedSigBuf, incomingSigBuf)
  ) {
    return { ok: false, reason: 'Invalid OAuth state signature.' };
  }

  let payload: SignedStatePayload;
  try {
    payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as SignedStatePayload;
  } catch {
    return { ok: false, reason: 'Unreadable OAuth state payload.' };
  }

  const now = Date.now();
  if (
    !payload ||
    typeof payload.jti !== 'string' ||
    typeof payload.nonceHash !== 'string' ||
    typeof payload.exp !== 'number'
  ) {
    return { ok: false, reason: 'Invalid OAuth state payload.' };
  }

  if (payload.exp <= now) {
    return { ok: false, reason: 'OAuth state expired. Please try signing in again.' };
  }

  pruneExpiryMap(usedStateIds, now);
  if (usedStateIds.has(payload.jti)) {
    return {
      ok: false,
      reason: 'OAuth state already used. Please try signing in again.',
    };
  }
  usedStateIds.set(payload.jti, payload.exp);

  const expectedNonceBuf = Buffer.from(payload.nonceHash, 'utf8');
  const actualNonceBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedNonceBuf.length === actualNonceBuf.length &&
    crypto.timingSafeEqual(expectedNonceBuf, actualNonceBuf);

  return valid
    ? { ok: true }
    : { ok: false, reason: 'Invalid OAuth state signature.' };
}

export function createSessionToken(
  accessToken: string,
  user: GitHubUserProfile,
  authMethod: SessionAuthMethod = 'oauth',
): string {
  const sid = crypto.randomBytes(16).toString('hex');
  const payload: EncryptedSessionPayload = {
    sid,
    accessToken,
    authMethod,
    user,
    exp: Date.now() + SESSION_TTL_MS,
  };

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getSessionEncKey(), iv);
  cipher.setAAD(Buffer.from('aerion:session:v1', 'utf8'));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function getSession(cookieValue: string | undefined): SessionEntry | null {
  if (!cookieValue) return null;
  const parts = cookieValue.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;

  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const encrypted = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getSessionEncKey(),
      iv,
    );
    decipher.setAAD(Buffer.from('aerion:session:v1', 'utf8'));
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString('utf8');

    const payload = JSON.parse(decrypted) as EncryptedSessionPayload;
    const now = Date.now();
    if (!payload || typeof payload.exp !== 'number' || payload.exp <= now) {
      return null;
    }

    pruneExpiryMap(revokedSids, now);
    if (revokedSids.has(payload.sid)) {
      return null;
    }

    return {
      sid: payload.sid,
      accessToken: payload.accessToken,
      authMethod: payload.authMethod === 'public_lookup' ? 'public_lookup' : 'oauth',
      user: payload.user,
      expiresAt: payload.exp,
    };
  } catch {
    return null;
  }
}

export function deleteSession(cookieValue: string | undefined): void {
  const session = getSession(cookieValue);
  if (session) {
    pruneExpiryMap(revokedSids, Date.now());
    revokedSids.set(session.sid, session.expiresAt);
  }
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
      .actions { display: flex; gap: 10px; align-items: center; }
      button, a.btn { background: #ffffff; color: #090b12; border: 0; border-radius: 6px; padding: 10px 18px; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; }
      a.btn-secondary { background: rgba(255,255,255,0.1); color: #f8fafc; border: 1px solid rgba(255,255,255,0.2); }
    </style>
  </head>
  <body>
    <p>${safeStatusText}</p>
    <div class="actions">
      <button type="button" onclick="window.close()">Close Window</button>
      <a class="btn btn-secondary" href="/">Return to Portal</a>
    </div>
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
