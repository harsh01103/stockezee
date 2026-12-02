import { useState, type FormEvent } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { authService, OWNER_EMAIL } from './authService';

export function OwnerLoginDialog({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const available = authService.mode === 'supabase';

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!available || busy) return;
    const normalized = email.trim().toLowerCase();
    if (normalized !== OWNER_EMAIL) {
      setError(`Only ${OWNER_EMAIL} can modify trades or model state.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await authService.signIn(OWNER_EMAIL, password, false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Administrator sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent>
        <DialogTitle>Trading administrator sign-in</DialogTitle>
        <DialogDescription>
          {available ? `Sign in with ${OWNER_EMAIL} to initiate, modify, or close trades. Viewing results does not require administrator access.`
            : 'Administrator authentication is unavailable. You can still view terminal results.'}
        </DialogDescription>
        <form className="grid gap-4" onSubmit={signIn}>
          <label className="grid gap-1 text-sm">Email
            <input className="rounded border bg-background p-2 text-sm" type="email" autoComplete="email"
              placeholder={OWNER_EMAIL} autoFocus required value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">Password
            <input className="rounded border bg-background p-2 text-sm" type="password" autoComplete="current-password"
              required value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <button className="rounded bg-primary p-2 text-sm font-semibold text-primary-foreground" disabled={!available || busy}>
            {busy ? 'Signing in…' : 'Sign in as Administrator'}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
