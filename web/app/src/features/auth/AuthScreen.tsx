import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, Eye, EyeOff, Inbox, KeyRound, Loader2, Lock, Mail, MailCheck, ShieldCheck, TrendingUp, User,
} from 'lucide-react';
import { useAuth } from '@/context/AuthProvider';
import { REPLAY } from '@/features/demo/lib/replay';
import {
  AuthError, EMAIL_RE, RESEND_COOLDOWN_S, authService, passwordChecks, passwordScore, readLocalInbox, type LocalMail,
} from './authService';

export type AuthView = 'login' | 'signup' | 'verify' | 'forgot' | 'reset' | 'recovery';

/* ------------------------------------------------------------------ brand side */

function MarketBackdrop() {
  // The real recorded NIFTY session, drawn as candles behind the brand panel.
  const { path, candles, w, h } = useMemo(() => {
    const cs = REPLAY.candles.filter((_, i) => i % 3 === 0);
    const hi = Math.max(...cs.map((c) => c.high));
    const lo = Math.min(...cs.map((c) => c.low));
    const W = 900;
    const H = 420;
    const x = (i: number) => (i / (cs.length - 1)) * W;
    const y = (v: number) => H - ((v - lo) / (hi - lo)) * (H - 40) - 20;
    return {
      w: W,
      h: H,
      path: cs.map((c, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(c.close).toFixed(1)}`).join(' '),
      candles: cs.map((c, i) => ({ x: x(i), o: y(c.open), c: y(c.close), hi: y(c.high), lo: y(c.low), up: c.close >= c.open })),
    };
  }, []);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[62%] w-full opacity-60" aria-hidden>
      <defs>
        <linearGradient id="auth-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2dd4a0" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2dd4a0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${path} L${w},${h} L0,${h} Z`} fill="url(#auth-area)" />
      {candles.map((c, i) => (
        <g key={i} opacity={0.55}>
          <line x1={c.x} x2={c.x} y1={c.hi} y2={c.lo} stroke={c.up ? '#2dd4a0' : '#f4617f'} strokeWidth={1} />
          <rect x={c.x - 2.2} width={4.4} y={Math.min(c.o, c.c)} height={Math.max(1, Math.abs(c.o - c.c))} fill={c.up ? '#2dd4a0' : '#f4617f'} />
        </g>
      ))}
      <motion.path d={path} fill="none" stroke="#2dd4a0" strokeWidth={2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2.6, ease: 'easeInOut' }} />
    </svg>
  );
}

function BrandPanel() {
  const first = REPLAY.candles[0];
  const last = REPLAY.candles[REPLAY.length - 1];
  const chg = last.close - first.open;
  return (
    <aside className="relative hidden overflow-hidden border-r border-white/[0.06] bg-[#080b11] lg:flex lg:flex-col">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-emerald-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[400px] w-[400px] rounded-full bg-sky-500/[0.07] blur-[120px]" />
      <MarketBackdrop />
      <div className="relative z-10 flex flex-1 flex-col p-12">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-[0_0_24px_rgba(45,212,160,0.4)]">
            <TrendingUp className="h-5 w-5 text-[#04130b]" strokeWidth={2.6} />
          </span>
          <span className="text-lg font-bold tracking-tight text-white">Study Stock</span>
        </div>
        <div className="mt-auto max-w-md pb-[30vh]">
          <div className="chip !border-emerald-400/30 !bg-emerald-400/10 !text-emerald-300"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Recorded NIFTY options session</div>
          <h2 className="mt-5 text-4xl font-extrabold leading-[1.1] tracking-tight text-white">Trade a real market day.<br /><span className="text-emerald-300">Risk nothing.</span></h2>
          <p className="mt-4 text-[0.9375rem] leading-relaxed text-white/60">A professional options terminal on recorded tick data, and a complete options course from your first call to iron condors.</p>
          <ul className="mt-6 space-y-2.5 text-sm text-white/75">
            {['Pro terminal: limit, stop-loss and bracket orders', 'Live payoff, Greeks and open-interest analytics', '30+ interactive lessons with quizzes and a final exam'].map((t) => (
              <li key={t} className="flex items-center gap-2.5"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400/15"><Check className="h-3 w-3 text-emerald-300" /></span>{t}</li>
            ))}
          </ul>
        </div>
        <div className="num relative z-10 flex items-center gap-6 rounded-xl border border-white/[0.07] bg-black/40 px-4 py-3 text-xs backdrop-blur">
          <div><div className="text-white/40">NIFTY 50 · {REPLAY.meta.date}</div><div className="text-base font-bold text-white">{last.close.toFixed(2)}</div></div>
          <div className={chg >= 0 ? 'pos' : 'neg'}>{chg >= 0 ? '+' : ''}{chg.toFixed(2)} ({((chg / first.open) * 100).toFixed(2)}%)</div>
          <div className="ml-auto text-white/40">Expiry {REPLAY.meta.expiry}</div>
        </div>
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------------ form parts */

function Field({ label, icon: Icon, error, children, hint }: { label: string; icon: typeof Mail; error?: string | null; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between text-xs font-semibold text-white/60">{label}{hint}</span>
      <span className={`flex items-center gap-2.5 rounded-xl border bg-white/[0.03] px-3.5 transition-colors focus-within:border-emerald-400/60 focus-within:bg-white/[0.05] ${error ? 'border-rose-400/60' : 'border-white/10'}`}>
        <Icon className="h-4 w-4 shrink-0 text-white/35" />
        {children}
      </span>
      {error && <span className="mt-1 block text-xs text-rose-300">{error}</span>}
    </label>
  );
}

const inputCls = 'h-12 w-full bg-transparent text-[0.9375rem] text-white placeholder:text-white/25 focus:outline-none';

function PasswordInput({ value, onChange, id, autoComplete, placeholder = '••••••••', testId }: { value: string; onChange: (v: string) => void; id: string; autoComplete: string; placeholder?: string; testId?: string }) {
  const [show, setShow] = useState(false);
  return (
    <>
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} className={inputCls} data-testid={testId} required />
      <button type="button" onClick={() => setShow(!show)} className="rounded-md p-1 text-white/35 hover:text-white" aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </>
  );
}

function StrengthMeter({ password }: { password: string }) {
  const score = passwordScore(password);
  const label = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong', 'Excellent'][score];
  const color = ['bg-rose-500', 'bg-rose-500', 'bg-amber-400', 'bg-yellow-300', 'bg-emerald-400', 'bg-emerald-400'][score];
  return (
    <div className="space-y-2" aria-live="polite">
      <div className="flex items-center gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => <span key={i} className={`h-1 flex-1 rounded-full transition-colors ${i < score ? color : 'bg-white/10'}`} />)}
        <span className="ml-2 w-16 text-right text-xs font-semibold text-white/50">{password ? label : ''}</span>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
        {passwordChecks(password).map((c) => (
          <li key={c.id} className={`flex items-center gap-1.5 text-xs ${c.ok ? 'text-emerald-300' : 'text-white/40'}`}>
            {c.ok ? <CheckCircle2 className="h-3 w-3" /> : <span className="h-3 w-3 rounded-full border border-white/20" />}{c.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function OtpBoxes({ value, onChange, onComplete, disabled }: { value: string; onChange: (v: string) => void; onComplete: (v: string) => void; disabled?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');
  const set = (next: string) => {
    const clean = next.replace(/\D/g, '').slice(0, 6);
    onChange(clean);
    if (clean.length === 6) onComplete(clean);
  };
  useEffect(() => {
    if (value === '') refs.current[0]?.focus();
  }, [value]);
  return (
    <div className="flex justify-between gap-2" role="group" aria-label="6-digit verification code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          data-testid={`otp-${i}`}
          maxLength={1}
          onPaste={(e) => {
            e.preventDefault();
            set(e.clipboardData.getData('text'));
            refs.current[Math.min(5, e.clipboardData.getData('text').replace(/\D/g, '').length)]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !d && i > 0) {
              set(value.slice(0, i - 1) + value.slice(i));
              refs.current[i - 1]?.focus();
            } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            else if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
          }}
          onChange={(e) => {
            const ch = e.target.value.replace(/\D/g, '').slice(-1);
            if (!ch) {
              set(value.slice(0, i) + value.slice(i + 1));
              return;
            }
            const arr = digits.slice();
            arr[i] = ch;
            set(arr.join(''));
            if (i < 5) refs.current[i + 1]?.focus();
          }}
          className={`num h-14 w-full min-w-0 rounded-xl border bg-white/[0.03] text-center text-2xl font-bold text-white transition-colors focus:border-emerald-400/70 focus:bg-white/[0.06] focus:outline-none ${d ? 'border-white/25' : 'border-white/10'}`}
        />
      ))}
    </div>
  );
}

function useCooldown() {
  const [until, setUntil] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => {
    if (until <= Date.now()) return;
    const id = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [until]);
  const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  return { left, start: () => setUntil(Date.now() + RESEND_COOLDOWN_S * 1000) };
}

/** Local mode only: the verification email is "delivered" here because no mail server is configured. */
function LocalInbox({ email, purpose }: { email: string; purpose: LocalMail['purpose'] }) {
  const [mail, setMail] = useState<LocalMail | null>(() => readLocalInbox(email).find((m) => m.purpose === purpose) ?? null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const h = (e: Event) => {
      const m = (e as CustomEvent<LocalMail>).detail;
      if (m.to === email.trim().toLowerCase() && m.purpose === purpose) setMail(m);
    };
    window.addEventListener('studystock:mail', h);
    return () => window.removeEventListener('studystock:mail', h);
  }, [email, purpose]);
  if (!mail) return null;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-sky-400/25 bg-sky-400/[0.06] p-3.5" data-testid="local-inbox">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-200"><Inbox className="h-3.5 w-3.5" /> Local inbox · offline mode</div>
      <div className="mt-2 rounded-lg border border-white/[0.06] bg-black/30 p-3">
        <div className="text-xs text-white/45">To: {mail.to}</div>
        <div className="text-sm font-semibold text-white">{mail.subject}</div>
        <div className="mt-2 flex items-center gap-3">
          <span className="num text-2xl font-bold tracking-[0.3em] text-white" data-testid="local-code">{mail.code}</span>
          <button type="button" className="btn-ghost !px-2.5 !py-1 text-xs" onClick={() => { navigator.clipboard?.writeText(mail.code).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <div className="mt-1 text-xs text-white/40">Valid for 10 minutes.</div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-white/45">No email server is configured, so the message is shown here. Add your Supabase URL and anon key to <code className="text-white/60">.env</code> to send real verification emails.</p>
    </motion.div>
  );
}

function Banner({ kind, children }: { kind: 'error' | 'success' | 'info'; children: ReactNode }) {
  const tone = kind === 'error' ? 'border-rose-400/30 bg-rose-500/10 text-rose-100' : kind === 'success' ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100' : 'border-sky-400/30 bg-sky-500/10 text-sky-100';
  return <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-3.5 py-2.5 text-[0.8125rem] leading-relaxed ${tone}`} data-testid={`auth-${kind}`}>{children}</motion.div>;
}

function Steps({ at }: { at: 0 | 1 | 2 }) {
  const items = ['Create account', 'Verify email', 'Log in'];
  return (
    <ol className="mb-7 flex items-center gap-2" aria-label="Sign-up progress">
      {items.map((t, i) => (
        <li key={t} className="flex flex-1 items-center gap-2">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i < at ? 'bg-emerald-400 text-[#04130b]' : i === at ? 'bg-white text-black' : 'bg-white/10 text-white/40'}`}>{i < at ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
          <span className={`hidden text-xs font-semibold sm:block ${i <= at ? 'text-white/80' : 'text-white/35'}`}>{t}</span>
          {i < 2 && <span className={`h-px flex-1 ${i < at ? 'bg-emerald-400/60' : 'bg-white/10'}`} />}
        </li>
      ))}
    </ol>
  );
}

const SubmitBtn = ({ loading, children, disabled, testId }: { loading: boolean; children: ReactNode; disabled?: boolean; testId?: string }) => (
  <button type="submit" disabled={loading || disabled} data-testid={testId} className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 text-[0.9375rem] font-bold text-[#04130b] shadow-[0_8px_30px_-8px_rgba(45,212,160,0.6)] transition-all hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">
    {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <>{children}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></>}
  </button>
);

/* ------------------------------------------------------------------ screen */

export function AuthScreen({ initialView = 'login' }: { initialView?: AuthView }) {
  const { mode, recovery, clearRecovery, justVerified, linkError } = useAuth();
  const [codeOpen, setCodeOpen] = useState(mode === 'local');
  const [view, setView] = useState<AuthView>(recovery ? 'recovery' : initialView);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(linkError ? `${linkError}. Use Log in or Forgot password below to request a new link.` : null);
  const [notice, setNotice] = useState<string | null>(justVerified ? 'Email verified. Log in with your new account to continue.' : null);
  const [touched, setTouched] = useState(false);
  const cooldown = useCooldown();

  useEffect(() => {
    if (recovery) setView('recovery');
  }, [recovery]);

  const go = (v: AuthView, keep?: { notice?: string }) => {
    setView(v);
    setError(null);
    setNotice(keep?.notice ?? null);
    setTouched(false);
    setCode('');
    if (v === 'login' || v === 'signup') {
      setPassword('');
      setConfirm('');
    }
  };

  const run = async (fn: () => Promise<void>) => {
    setLoading(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      const err = e instanceof AuthError ? e : new AuthError('unknown', e instanceof Error ? e.message : 'Something went wrong.');
      if (err.code === 'unverified') {
        setView('verify');
        setNotice(err.message);
        cooldown.start();
      } else {
        setError(err.message);
        if (err.code === 'invalid' || err.code === 'expired') setCode('');
      }
    } finally {
      setLoading(false);
    }
  };

  const emailErr = touched && !EMAIL_RE.test(email.trim()) ? 'Enter a valid email address.' : null;
  const strongEnough = passwordScore(password) >= 4;

  const onSignup = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!name.trim()) return setError('Tell us what to call you.');
    if (!EMAIL_RE.test(email.trim())) return;
    if (!strongEnough) return setError('Choose a stronger password: it must meet all four requirements.');
    if (password !== confirm) return setError('Passwords do not match.');
    run(async () => {
      const res = await authService.signUp(name.trim(), email, password);
      if (res?.autoConfirmed) {
        setPassword('');
        setConfirm('');
        go('login', { notice: 'Account created and ready! Log in with your email and password.' });
        return;
      }
      cooldown.start();
      go('verify', { notice: mode === 'supabase' ? `We sent a confirmation email to ${email.trim()}.` : `We sent a 6-digit code to ${email.trim()}.` });
    });
  };

  const onVerify = (c = code) => {
    if (c.length !== 6) return setError('Enter all 6 digits.');
    run(async () => {
      await authService.verifyEmail(email, c);
      setPassword('');
      go('login', { notice: 'Email verified. Log in with your new account to continue.' });
    });
  };

  const onLogin = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!EMAIL_RE.test(email.trim())) return;
    run(async () => {
      await authService.signIn(email, password, remember);
    });
  };

  const onForgot = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!EMAIL_RE.test(email.trim())) return;
    run(async () => {
      await authService.requestPasswordReset(email);
      cooldown.start();
      go('reset', {
        notice: mode === 'supabase'
          ? `If an account exists for ${email.trim()}, a password reset link is on its way.`
          : `If an account exists for ${email.trim()}, a reset code is on its way.`,
      });
    });
  };

  const onReset = (e: FormEvent) => {
    e.preventDefault();
    if (view === 'reset' && code.length !== 6) return setError('Enter the 6-digit code from the email.');
    if (!strongEnough) return setError('Choose a stronger password: it must meet all four requirements.');
    if (password !== confirm) return setError('Passwords do not match.');
    run(async () => {
      await authService.resetPassword(email, view === 'reset' ? code : null, password);
      clearRecovery();
      setPassword('');
      go('login', { notice: 'Password updated. Log in with your new password.' });
    });
  };

  const resend = () =>
    run(async () => {
      if (view === 'reset') await authService.requestPasswordReset(email);
      else await authService.resendVerification(email);
      cooldown.start();
      setNotice(mode === 'supabase' ? `A new email was sent to ${email.trim()}.` : `A new code was sent to ${email.trim()}.`);
    });

  const title: Record<AuthView, [string, string]> = {
    login: ['Welcome back', 'Log in to open your trading terminal and courses.'],
    signup: ['Create your account', 'Free. Your progress and paper portfolio stay with your account.'],
    verify: ['Check your email', ''],
    forgot: ['Reset your password', mode === 'supabase' ? 'Enter your account email and we will send a password reset link.' : 'Enter your account email and we will send a reset code.'],
    reset: ['Set a new password', ''],
    recovery: ['Set a new password', 'You opened a reset link. Choose a new password.'],
  };

  return (
    <div className="grid min-h-screen bg-[#0b0e14] lg:grid-cols-[1.05fr_1fr]" data-testid="auth-screen">
      <BrandPanel />
      <main className="relative flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(45,212,160,0.07),transparent_60%)]" />
        <div className="relative w-full max-w-[420px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600"><TrendingUp className="h-[18px] w-[18px] text-[#04130b]" strokeWidth={2.6} /></span>
            <span className="text-[1.0625rem] font-bold tracking-tight text-white">Study Stock</span>
          </div>

          {(view === 'signup' || view === 'verify') && <Steps at={view === 'signup' ? 0 : 1} />}

          <AnimatePresence mode="wait">
            <motion.div key={view} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.22 }}>
              {view === 'verify' ? (
                <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-400/10"><MailCheck className="h-6 w-6 text-emerald-300" /></div>
              ) : (view === 'reset' || view === 'recovery' || view === 'forgot') && (
                <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]"><KeyRound className="h-6 w-6 text-white/80" /></div>
              )}
              <h1 className="text-[1.75rem] font-extrabold tracking-tight text-white" data-testid="auth-title">{title[view][0]}</h1>
              <p className="mb-6 mt-1.5 text-sm text-white/55">
                {view === 'verify' ? (mode === 'supabase' ? <>Open the email we sent to <b className="text-white">{email.trim() || 'your email'}</b> and click <b className="text-white">Confirm your mail</b>.</> : <>Enter the 6-digit code we sent to <b className="text-white">{email.trim() || 'your email'}</b>.</>) : view === 'reset' ? (mode === 'supabase' ? <>Open the email we sent to <b className="text-white">{email.trim() || 'your email'}</b> and click <b className="text-white">Reset Password</b>.</> : <>Enter the code sent to <b className="text-white">{email.trim()}</b> and choose a new password.</>) : title[view][1]}
              </p>

              <div className="space-y-4">
                {notice && <Banner kind={view === 'login' ? 'success' : 'info'}>{notice}</Banner>}
                {error && <Banner kind="error">{error}</Banner>}

                {view === 'login' && (
                  <form onSubmit={onLogin} className="space-y-4" noValidate>
                    <Field label="Email" icon={Mail} error={emailErr}>
                      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" className={inputCls} data-testid="auth-email" required />
                    </Field>
                    <Field label="Password" icon={Lock} hint={<button type="button" className="text-xs font-semibold text-emerald-300 hover:text-emerald-200" onClick={() => go('forgot')}>Forgot password?</button>}>
                      <PasswordInput id="login-pw" value={password} onChange={setPassword} autoComplete="current-password" testId="auth-password" />
                    </Field>
                    <label className="flex cursor-pointer items-center gap-2 text-[0.8125rem] text-white/60">
                      <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded accent-emerald-400" /> Keep me signed in for 30 days
                    </label>
                    <SubmitBtn loading={loading} testId="auth-submit">Log in</SubmitBtn>
                  </form>
                )}

                {view === 'signup' && (
                  <form onSubmit={onSignup} className="space-y-4" noValidate>
                    <Field label="Name" icon={User}>
                      <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your name" className={inputCls} data-testid="auth-name" required />
                    </Field>
                    <Field label="Email" icon={Mail} error={emailErr}>
                      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" className={inputCls} data-testid="auth-email" required />
                    </Field>
                    <Field label="Password" icon={Lock}>
                      <PasswordInput id="signup-pw" value={password} onChange={setPassword} autoComplete="new-password" testId="auth-password" />
                    </Field>
                    <StrengthMeter password={password} />
                    <Field label="Confirm password" icon={ShieldCheck} error={confirm && confirm !== password ? 'Passwords do not match.' : null}>
                      <PasswordInput id="signup-confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" testId="auth-confirm" />
                    </Field>
                    <SubmitBtn loading={loading} testId="auth-submit">Create account</SubmitBtn>
                  </form>
                )}

                {view === 'verify' && (
                  <div className="space-y-4">
                    {mode === 'supabase' && (
                      <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4" data-testid="link-instructions">
                        <ol className="space-y-2 text-sm text-white/75">
                          <li className="flex gap-2.5"><span className="num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-xs font-bold text-emerald-300">1</span>Open the email from Supabase Auth (check spam and promotions).</li>
                          <li className="flex gap-2.5"><span className="num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-xs font-bold text-emerald-300">2</span>Click <b className="text-white">Confirm your mail</b>. You'll come back here with your email verified.</li>
                          <li className="flex gap-2.5"><span className="num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-xs font-bold text-emerald-300">3</span>Log in with your email and password.</li>
                        </ol>
                        <button type="button" onClick={() => go('login')} className="group flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 text-sm font-bold text-[#04130b] hover:bg-emerald-300" data-testid="confirmed-login">
                          I've confirmed my email, log in <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                    {mode === 'supabase' && (
                      <button type="button" onClick={() => setCodeOpen(!codeOpen)} className="text-[0.8125rem] font-semibold text-white/50 hover:text-white" aria-expanded={codeOpen}>{codeOpen ? 'Hide code entry' : 'Got a 6-digit code instead?'}</button>
                    )}
                    {codeOpen && (
                      <>
                        <OtpBoxes value={code} onChange={setCode} onComplete={(c) => onVerify(c)} disabled={loading} />
                        <form onSubmit={(e) => { e.preventDefault(); onVerify(); }}>
                          <SubmitBtn loading={loading} disabled={code.length !== 6} testId="verify-submit">Verify email</SubmitBtn>
                        </form>
                      </>
                    )}
                    <div className="flex items-center justify-between text-[0.8125rem]">
                      <span className="text-white/45">Didn't get it? Check spam.</span>
                      <button type="button" onClick={resend} disabled={cooldown.left > 0 || loading} className="font-semibold text-emerald-300 hover:text-emerald-200 disabled:text-white/30">
                        {cooldown.left > 0 ? `Resend in ${cooldown.left}s` : mode === 'supabase' ? 'Resend email' : 'Resend code'}
                      </button>
                    </div>
                    {mode === 'local' && <LocalInbox email={email} purpose="verify" />}
                  </div>
                )}

                {view === 'forgot' && (
                  <form onSubmit={onForgot} className="space-y-4" noValidate>
                    <Field label="Email" icon={Mail} error={emailErr}>
                      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" className={inputCls} data-testid="auth-email" required />
                    </Field>
                    <SubmitBtn loading={loading}>{mode === 'supabase' ? 'Send reset link' : 'Send reset code'}</SubmitBtn>
                  </form>
                )}

                {view === 'reset' && mode === 'supabase' && (
                  <div className="space-y-4">
                    <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4" data-testid="reset-link-instructions">
                      <ol className="space-y-2 text-sm text-white/75">
                        <li className="flex gap-2.5"><span className="num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-xs font-bold text-emerald-300">1</span>Open the reset email from Supabase Auth (check spam/promotions).</li>
                        <li className="flex gap-2.5"><span className="num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-xs font-bold text-emerald-300">2</span>Click <b className="text-white">Reset Password</b> inside the email to return straight here and set a new password.</li>
                      </ol>
                    </div>
                    <div className="flex items-center justify-between text-[0.8125rem]">
                      <button type="button" onClick={() => setCodeOpen(!codeOpen)} className="font-semibold text-white/50 hover:text-white" aria-expanded={codeOpen}>
                        {codeOpen ? 'Hide code entry' : 'Got a 6-digit code instead?'}
                      </button>
                      <button type="button" onClick={resend} disabled={cooldown.left > 0 || loading} className="font-semibold text-emerald-300 hover:text-emerald-200 disabled:text-white/30">
                        {cooldown.left > 0 ? `Resend in ${cooldown.left}s` : 'Resend email'}
                      </button>
                    </div>
                  </div>
                )}

                {(view === 'recovery' || (view === 'reset' && (mode === 'local' || codeOpen))) && (
                  <form onSubmit={onReset} className="space-y-4" noValidate>
                    {view === 'reset' && (
                      <>
                        <OtpBoxes value={code} onChange={setCode} onComplete={() => undefined} disabled={loading} />
                        {mode === 'local' && (
                          <div className="flex justify-end text-[0.8125rem]">
                            <button type="button" onClick={resend} disabled={cooldown.left > 0 || loading} className="font-semibold text-emerald-300 hover:text-emerald-200 disabled:text-white/30">{cooldown.left > 0 ? `Resend in ${cooldown.left}s` : 'Resend code'}</button>
                          </div>
                        )}
                      </>
                    )}
                    <Field label="New password" icon={Lock}>
                      <PasswordInput id="reset-pw" value={password} onChange={setPassword} autoComplete="new-password" />
                    </Field>
                    <StrengthMeter password={password} />
                    <Field label="Confirm new password" icon={ShieldCheck} error={confirm && confirm !== password ? 'Passwords do not match.' : null}>
                      <PasswordInput id="reset-confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" />
                    </Field>
                    <SubmitBtn loading={loading}>Update password</SubmitBtn>
                    {view === 'reset' && mode === 'local' && <LocalInbox email={email} purpose="reset" />}
                  </form>
                )}
              </div>

              <div className="mt-8 border-t border-white/[0.07] pt-5 text-center text-sm text-white/50">
                {view === 'login' && <>New to Study Stock? <button type="button" className="font-semibold text-white hover:text-emerald-300" onClick={() => go('signup')} data-testid="to-signup">Create an account</button></>}
                {view === 'signup' && <>Already have an account? <button type="button" className="font-semibold text-white hover:text-emerald-300" onClick={() => go('login')} data-testid="to-login">Log in</button></>}
                {(view === 'verify' || view === 'forgot' || view === 'reset' || view === 'recovery') && (
                  <button type="button" className="inline-flex items-center gap-1.5 font-semibold text-white/70 hover:text-white" onClick={() => { clearRecovery(); go(view === 'verify' ? 'signup' : 'login'); }}>
                    <ArrowLeft className="h-4 w-4" /> {view === 'verify' ? 'Use a different email' : 'Back to log in'}
                  </button>
                )}
              </div>
              <p className="mt-4 text-center text-xs text-white/30">{mode === 'supabase' ? 'Secured by Supabase Auth · email verification required' : 'Offline mode · accounts are stored securely in this browser'}</p>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
