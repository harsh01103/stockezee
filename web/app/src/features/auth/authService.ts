/**
 * Email authentication service.
 *
 * Two interchangeable backends behind one interface:
 *  - "supabase": real email/password accounts via Supabase Auth. Sign-up sends a verification
 *    email (6-digit code and/or confirmation link), password resets go by email too.
 *  - "local": used when no Supabase credentials are configured. Accounts live in this browser
 *    (passwords are salted + PBKDF2-hashed) and the verification email is delivered to an
 *    on-screen "local inbox" so the full sign-up → verify → log-in flow still works offline.
 */
import { isSupabaseConfigured, supabase } from '@/lib/supabaseClient';

export type AuthMode = 'supabase' | 'local';
export const AUTH_MODE: AuthMode = isSupabaseConfigured ? 'supabase' : 'local';

/**
 * Read before Supabase consumes the URL: did the user just open the confirmation link from the
 * sign-up email? (Supabase's default email template sends a link rather than a 6-digit code.)
 */
const startHash = typeof window !== 'undefined' ? window.location.hash + window.location.search : '';
export const OPENED_CONFIRMATION_LINK = AUTH_MODE === 'supabase' && /[#&?]type=(signup|email)(&|$)/.test(startHash);
export const OPENED_RECOVERY_LINK = AUTH_MODE === 'supabase' && /[#&?]type=recovery(&|$)/.test(startHash);
/** Error carried back by an expired or already-used email link, if any. */
export const EMAIL_LINK_ERROR: string | null = (() => {
  const m = startHash.match(/error_description=([^&]+)/);
  return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null;
})();

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  /** Kept for compatibility with pages that read Supabase-style metadata. */
  user_metadata: { username: string };
  last_sign_in_at?: string;
}

export interface LocalMail {
  to: string;
  subject: string;
  code: string;
  sentAt: number;
  purpose: 'verify' | 'reset';
}

export class AuthError extends Error {
  code: 'invalid' | 'unverified' | 'exists' | 'locked' | 'expired' | 'rate' | 'network' | 'unknown';
  constructor(code: AuthError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

export const RESEND_COOLDOWN_S = 30;
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_FAILED = 5;
const LOCK_MS = 60 * 1000;

export function buildAuthRedirectUrl(origin: string, pathname: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanPath = !pathname || pathname === '/index.html' ? '/' : pathname;
  return `${cleanOrigin}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;
}

const redirectUrl = () => buildAuthRedirectUrl(window.location.origin, window.location.pathname);
const norm = (email: string) => email.trim().toLowerCase();

/* ------------------------------------------------------------------ validation */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function passwordChecks(pw: string) {
  return [
    { id: 'len', label: 'At least 8 characters', ok: pw.length >= 8 },
    { id: 'case', label: 'Upper & lower case letters', ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
    { id: 'num', label: 'A number', ok: /\d/.test(pw) },
    { id: 'sym', label: 'A symbol (!@#$…)', ok: /[^A-Za-z0-9]/.test(pw) },
  ];
}

export function passwordScore(pw: string): number {
  if (!pw) return 0;
  return passwordChecks(pw).filter((c) => c.ok).length + (pw.length >= 12 ? 1 : 0);
}

/* ------------------------------------------------------------------ local backend */

interface LocalUserRecord {
  id: string;
  email: string;
  name: string;
  salt: string;
  hash: string;
  verified: boolean;
  createdAt: string;
  code?: { value: string; expires: number; sentAt: number; purpose: 'verify' | 'reset' };
  failed: number;
  lockedUntil: number;
}

const USERS_KEY = 'studystock.auth.users.v1';
const SESSION_KEY = 'studystock.auth.session.v1';
const INBOX_KEY = 'studystock.auth.inbox.v1';

function readUsers(): Record<string, LocalUserRecord> {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || '{}');
  } catch {
    return {};
  }
}
function writeUsers(u: Record<string, LocalUserRecord>) {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(u));
  } catch {
    /* storage unavailable */
  }
}

const toHex = (buf: ArrayBuffer | Uint8Array) => Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');

function randomHex(bytes: number) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return toHex(a);
}

function randomCode() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return String(a[0] % 1_000_000).padStart(6, '0');
}

/** Minimal SHA-256 (used only when WebCrypto's subtle API is unavailable, e.g. plain-http LAN). */
function sha256Fallback(msg: string): string {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bytes = Array.from(new TextEncoder().encode(msg));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    const w = new Array<number>(64);
    for (let i = 0; i < 16; i++) w[i] = (bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const key = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 120_000, hash: 'SHA-256' }, key, 256);
    return 'pbkdf2$' + toHex(bits);
  }
  let h = salt + password;
  for (let i = 0; i < 2000; i++) h = sha256Fallback(h + salt);
  return 'sha256x$' + h;
}

const toAuthUser = (r: Pick<LocalUserRecord, 'id' | 'email' | 'name' | 'createdAt'>): AuthUser => ({
  id: r.id,
  email: r.email,
  name: r.name,
  createdAt: r.createdAt,
  user_metadata: { username: r.name },
});

function deliver(mail: LocalMail) {
  try {
    const inbox: LocalMail[] = JSON.parse(localStorage.getItem(INBOX_KEY) || '[]');
    inbox.unshift(mail);
    localStorage.setItem(INBOX_KEY, JSON.stringify(inbox.slice(0, 10)));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('studystock:mail', { detail: mail }));
}

export function readLocalInbox(email?: string): LocalMail[] {
  try {
    const inbox: LocalMail[] = JSON.parse(localStorage.getItem(INBOX_KEY) || '[]');
    return email ? inbox.filter((m) => m.to === norm(email)) : inbox;
  } catch {
    return [];
  }
}

function issueCode(rec: LocalUserRecord, purpose: 'verify' | 'reset') {
  const now = Date.now();
  if (rec.code && rec.code.purpose === purpose && now - rec.code.sentAt < RESEND_COOLDOWN_S * 1000) {
    throw new AuthError('rate', `Please wait ${Math.ceil((RESEND_COOLDOWN_S * 1000 - (now - rec.code.sentAt)) / 1000)}s before requesting another code.`);
  }
  const value = randomCode();
  rec.code = { value, expires: now + CODE_TTL_MS, sentAt: now, purpose };
  deliver({ to: rec.email, code: value, sentAt: now, purpose, subject: purpose === 'verify' ? 'Verify your Study Stock email' : 'Reset your Study Stock password' });
}

function checkCode(rec: LocalUserRecord, code: string, purpose: 'verify' | 'reset') {
  if (!rec.code || rec.code.purpose !== purpose) throw new AuthError('invalid', 'No active code. Request a new one.');
  if (Date.now() > rec.code.expires) throw new AuthError('expired', 'This code has expired. Request a new one.');
  if (rec.code.value !== code.trim()) throw new AuthError('invalid', 'That code is not correct. Check the email and try again.');
}

function saveSession(user: AuthUser, remember: boolean) {
  const payload = JSON.stringify({ user, expires: Date.now() + (remember ? 30 : 1) * 24 * 3600 * 1000 });
  try {
    (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, payload);
    (remember ? sessionStorage : localStorage).removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function loadLocalSession(): AuthUser | null {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(SESSION_KEY);
      if (!raw) continue;
      const s = JSON.parse(raw) as { user: AuthUser; expires: number };
      if (s.expires > Date.now() && readUsers()[norm(s.user.email)]?.verified) return s.user;
      store.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
  }
  return null;
}

/* ------------------------------------------------------------------ public API */

type Listener = (user: AuthUser | null, event?: 'recovery') => void;

function fromSupabase(u: { id: string; email?: string; created_at: string; last_sign_in_at?: string; user_metadata?: Record<string, unknown> } | null | undefined): AuthUser | null {
  if (!u) return null;
  const name = String(u.user_metadata?.username ?? u.user_metadata?.name ?? (u.email ?? 'trader').split('@')[0]);
  return { id: u.id, email: u.email ?? '', name, createdAt: u.created_at, last_sign_in_at: u.last_sign_in_at, user_metadata: { username: name } };
}

function mapSupabaseError(message: string): AuthError {
  const m = message.toLowerCase();
  if (m.includes('email not confirmed')) return new AuthError('unverified', 'Your email is not verified yet. We sent you a new confirmation email.');
  if (m.includes('invalid login credentials')) return new AuthError('invalid', 'Incorrect email or password.');
  if (m.includes('already registered') || m.includes('already been registered')) return new AuthError('exists', 'An account with this email already exists. Log in instead.');
  if (m.includes('expired') || m.includes('invalid') && m.includes('token')) return new AuthError('expired', 'That code is invalid or has expired. Request a new one.');
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes') || m.includes('once every')) return new AuthError('rate', 'Too many requests. Please wait a moment and try again.');
  if (m.includes('fetch') || m.includes('network')) return new AuthError('network', 'Could not reach the authentication server. Check your connection.');
  return new AuthError('unknown', message);
}

export const OWNER_EMAIL = 'hajmera011@gmail.com';
export const isOwnerEmail = (email?: string | null): boolean =>
  String(email || '').trim().toLowerCase() === OWNER_EMAIL;

export const authService = {
  mode: AUTH_MODE,

  /** Current Supabase access token, if signed in under Supabase mode. */
  async getAccessToken(): Promise<string | null> {
    if (AUTH_MODE === 'supabase') {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    }
    return null;
  },

  /** Current user, if a valid session exists. */
  async current(): Promise<AuthUser | null> {
    if (AUTH_MODE === 'supabase') {
      const { data } = await supabase.auth.getSession();
      return fromSupabase(data.session?.user);
    }
    return loadLocalSession();
  },

  subscribe(fn: Listener): () => void {
    if (AUTH_MODE === 'supabase') {
      const { data } = supabase.auth.onAuthStateChange((event, session) => fn(fromSupabase(session?.user), event === 'PASSWORD_RECOVERY' ? 'recovery' : undefined));
      return () => data.subscription.unsubscribe();
    }
    const h = () => fn(loadLocalSession());
    window.addEventListener('studystock:auth', h);
    window.addEventListener('storage', h);
    return () => {
      window.removeEventListener('studystock:auth', h);
      window.removeEventListener('storage', h);
    };
  },

  /** Creates the account and sends the verification email (with backend fallback on Supabase email rate limits). Never signs the user in. */
  async signUp(name: string, email: string, password: string): Promise<{ autoConfirmed?: boolean }> {
    const e = norm(email);
    if (AUTH_MODE === 'supabase') {
      const { data, error } = await supabase.auth.signUp({ email: e, password, options: { data: { username: name }, emailRedirectTo: redirectUrl() } });
      if (error) {
        const mapped = mapSupabaseError(error.message);
        const isRate = mapped.code === 'rate' || (error as { status?: number }).status === 429;
        if (isRate) {
          let resp: Response;
          try {
            resp = await fetch('/api/auth/register', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name, email: e, password }),
            });
          } catch {
            throw mapped;
          }
          const payload = await resp.json().catch(() => ({} as { code?: AuthError['code']; error?: string; autoConfirmed?: boolean }));
          if (!resp.ok) {
            throw new AuthError(payload.code || (resp.status === 409 ? 'exists' : resp.status === 429 ? 'rate' : 'unknown'), payload.error || mapped.message);
          }
          return { autoConfirmed: Boolean(payload.autoConfirmed) };
        }
        throw mapped;
      }
      if (data.user && data.user.identities && data.user.identities.length === 0) throw new AuthError('exists', 'An account with this email already exists. Log in instead.');
      // Projects with "Confirm email" turned off return a session straight away: still require an explicit log-in.
      if (data.session) await supabase.auth.signOut();
      return { autoConfirmed: false };
    }
    const users = readUsers();
    const existing = users[e];
    if (existing?.verified) throw new AuthError('exists', 'An account with this email already exists. Log in instead.');
    const salt = randomHex(16);
    const rec: LocalUserRecord = {
      id: existing?.id ?? `local-${randomHex(8)}`,
      email: e,
      name,
      salt,
      hash: await hashPassword(password, salt),
      verified: false,
      createdAt: new Date().toISOString(),
      failed: 0,
      lockedUntil: 0,
    };
    issueCode(rec, 'verify');
    users[e] = rec;
    writeUsers(users);
    return { autoConfirmed: false };
  },

  async resendVerification(email: string): Promise<void> {
    const e = norm(email);
    if (AUTH_MODE === 'supabase') {
      const { error } = await supabase.auth.resend({ type: 'signup', email: e, options: { emailRedirectTo: redirectUrl() } });
      if (error) throw mapSupabaseError(error.message);
      return;
    }
    const users = readUsers();
    const rec = users[e];
    if (!rec) throw new AuthError('invalid', 'No account found for this email. Sign up first.');
    if (rec.verified) throw new AuthError('invalid', 'This email is already verified. Log in.');
    issueCode(rec, 'verify');
    writeUsers(users);
  },

  /** Confirms the 6-digit code. The user must log in afterwards. */
  async verifyEmail(email: string, code: string): Promise<void> {
    const e = norm(email);
    if (AUTH_MODE === 'supabase') {
      const { error } = await supabase.auth.verifyOtp({ email: e, token: code.trim(), type: 'signup' });
      if (error) throw mapSupabaseError(error.message);
      await supabase.auth.signOut();
      return;
    }
    const users = readUsers();
    const rec = users[e];
    if (!rec) throw new AuthError('invalid', 'No account found for this email.');
    checkCode(rec, code, 'verify');
    rec.verified = true;
    rec.code = undefined;
    writeUsers(users);
  },

  async signIn(email: string, password: string, remember: boolean): Promise<AuthUser> {
    const e = norm(email);
    if (AUTH_MODE === 'supabase') {
      const { data, error } = await supabase.auth.signInWithPassword({ email: e, password });
      if (error) {
        const err = mapSupabaseError(error.message);
        if (err.code === 'unverified') await supabase.auth.resend({ type: 'signup', email: e, options: { emailRedirectTo: redirectUrl() } }).catch(() => undefined);
        throw err;
      }
      return fromSupabase(data.user)!;
    }
    const users = readUsers();
    const rec = users[e];
    if (!rec) throw new AuthError('invalid', 'Incorrect email or password.');
    if (rec.lockedUntil > Date.now()) throw new AuthError('locked', `Too many failed attempts. Try again in ${Math.ceil((rec.lockedUntil - Date.now()) / 1000)}s.`);
    if ((await hashPassword(password, rec.salt)) !== rec.hash) {
      rec.failed += 1;
      if (rec.failed >= MAX_FAILED) {
        rec.lockedUntil = Date.now() + LOCK_MS;
        rec.failed = 0;
      }
      writeUsers(users);
      throw new AuthError('invalid', rec.lockedUntil > Date.now() ? 'Too many failed attempts. Account locked for 60 seconds.' : `Incorrect email or password. ${MAX_FAILED - rec.failed} attempt${MAX_FAILED - rec.failed === 1 ? '' : 's'} left.`);
    }
    rec.failed = 0;
    if (!rec.verified) {
      try {
        issueCode(rec, 'verify');
      } catch {
        /* a code was sent moments ago */
      }
      writeUsers(users);
      throw new AuthError('unverified', 'Your email is not verified yet. Enter the code we sent you.');
    }
    writeUsers(users);
    const user = { ...toAuthUser(rec), last_sign_in_at: new Date().toISOString() };
    saveSession(user, remember);
    window.dispatchEvent(new Event('studystock:auth'));
    return user;
  },

  async requestPasswordReset(email: string): Promise<void> {
    const e = norm(email);
    if (AUTH_MODE === 'supabase') {
      const { error } = await supabase.auth.resetPasswordForEmail(e, { redirectTo: redirectUrl() });
      if (error) throw mapSupabaseError(error.message);
      return;
    }
    const users = readUsers();
    const rec = users[e];
    // Do not reveal whether an account exists.
    if (!rec || !rec.verified) return;
    issueCode(rec, 'reset');
    writeUsers(users);
  },

  /** Completes a reset with the emailed code (or, for Supabase link flow, an active recovery session). */
  async resetPassword(email: string, code: string | null, newPassword: string): Promise<void> {
    const e = norm(email);
    if (AUTH_MODE === 'supabase') {
      if (code) {
        const { error } = await supabase.auth.verifyOtp({ email: e, token: code.trim(), type: 'recovery' });
        if (error) throw mapSupabaseError(error.message);
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw mapSupabaseError(error.message);
      await supabase.auth.signOut();
      return;
    }
    const users = readUsers();
    const rec = users[e];
    if (!rec) throw new AuthError('invalid', 'That code is not correct.');
    checkCode(rec, code ?? '', 'reset');
    rec.salt = randomHex(16);
    rec.hash = await hashPassword(newPassword, rec.salt);
    rec.code = undefined;
    rec.failed = 0;
    rec.lockedUntil = 0;
    writeUsers(users);
  },

  async signOut(): Promise<void> {
    if (AUTH_MODE === 'supabase') {
      await supabase.auth.signOut();
      return;
    }
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event('studystock:auth'));
  },
};
