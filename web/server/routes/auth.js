import { OWNER_EMAIL } from '../services/ownerAuth.js';
import { Router } from 'express';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const WINDOW_MS = 15 * 60_000;
const MAX_PER_IP = 10;

function isStrongPassword(pw) {
    return typeof pw === 'string'
        && pw.length >= 8
        && /[A-Z]/.test(pw)
        && /[a-z]/.test(pw)
        && /\d/.test(pw)
        && /[^A-Za-z0-9]/.test(pw);
}

/**
 * Backend fallback registration endpoint used when Supabase Auth's built-in
 * confirmation email quota triggers a 429 rate-limit error in the browser.
 */
export function authRouter(supabase = null) {
    const router = Router();
    const hitsByIp = new Map();

    function checkIpQuota(ip) {
        const now = Date.now();
        if (hitsByIp.size > 500) hitsByIp.clear();
        const recent = (hitsByIp.get(ip) || []).filter(ts => now - ts < WINDOW_MS);
        if (recent.length >= MAX_PER_IP) return false;
        recent.push(now);
        hitsByIp.set(ip, recent);
        return true;
    }

    router.post('/register', async (req, res) => {
        if (!supabase?.auth?.admin) {
            return res.status(503).json({ code: 'unavailable', error: 'Authentication service is not configured.' });
        }

        const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
        const clientIp = forwarded || req.ip || 'unknown';
        if (!checkIpQuota(clientIp)) {
            return res.status(429).json({
                code: 'rate',
                error: 'Too many signup attempts from this connection. Please wait 15 minutes and try again.'
            });
        }

        const name = String(req.body?.name || '').trim();
        const email = String(req.body?.email || '').trim().toLowerCase();
        const password = String(req.body?.password || '');

        if (!name || name.length > 80) {
            return res.status(400).json({ code: 'invalid', error: 'Please enter your name.' });
        }
        if (!EMAIL_RE.test(email)) {
            return res.status(400).json({ code: 'invalid', error: 'Enter a valid email address.' });
        }
        if (email === OWNER_EMAIL) {
            return res.status(403).json({ code: 'reserved', error: 'Use verified email sign-in for this account.' });
        }
        if (!isStrongPassword(password)) {
            return res.status(400).json({
                code: 'invalid',
                error: 'Password must be at least 8 characters and include upper/lower case letters, a number, and a symbol.'
            });
        }

        try {
            const { data, error } = await supabase.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
                user_metadata: { username: name }
            });

            if (error) {
                const msg = String(error.message || '').toLowerCase();
                if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
                    return res.status(409).json({
                        code: 'exists',
                        error: 'An account with this email already exists. Log in instead.'
                    });
                }
                return res.status(400).json({ code: 'unknown', error: error.message });
            }

            return res.status(201).json({
                ok: true,
                autoConfirmed: true,
                user: { id: data.user?.id, email: data.user?.email }
            });
        } catch (err) {
            return res.status(500).json({
                code: 'unknown',
                error: err instanceof Error ? err.message : 'Unable to register account right now.'
            });
        }
    });

    return router;
}
