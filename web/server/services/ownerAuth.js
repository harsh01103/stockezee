const DEFAULT_OWNER_EMAIL = (process.env.OWNER_EMAIL || 'hajmera011@gmail.com').trim().toLowerCase();

function isLoopbackAddress(addr) {
    if (!addr || typeof addr !== 'string') return false;
    const normalized = addr.trim().toLowerCase();
    return normalized === '127.0.0.1' || normalized === '::1' || normalized === '::ffff:127.0.0.1';
}

function isUnproxiedLocalWorker(req) {
    const remoteAddr = req.socket?.remoteAddress || req.ip || '';
    if (!isLoopbackAddress(remoteAddr)) return false;
    if (
        req.headers['x-forwarded-for'] ||
        req.headers['x-forwarded-proto'] ||
        req.headers['x-forwarded-host'] ||
        req.headers['forwarded'] ||
        req.headers['origin'] ||
        req.headers['referer']
    ) {
        return false;
    }
    const ua = String(req.headers['user-agent'] || '');
    if (/mozilla\//i.test(ua)) return false;
    return true;
}

/**
 * Extract bearer token from Authorization header.
 * @param {import('express').Request} req
 * @returns {string | null}
 */
export function extractBearerToken(req) {
    const raw = req.headers?.authorization;
    if (typeof raw !== 'string') return null;
    const match = raw.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : null;
}

/**
 * Creates Express middleware restricting mutations to the verified owner email.
 * @param {object | null} supabase Supabase admin/service client with `auth.getUser(token)`
 * @param {{ ownerEmail?: string, allowLocalWorker?: boolean }} [options]
 */
export function createOwnerGuard(supabase, { ownerEmail = DEFAULT_OWNER_EMAIL, allowLocalWorker = false } = {}) {
    const normalizedOwner = String(ownerEmail || DEFAULT_OWNER_EMAIL).trim().toLowerCase();

    return async function requireOwner(req, res, next) {
        const token = extractBearerToken(req);

        // Unproxied VM loopback automation (e.g. Python runner) executes without browser/proxy headers.
        if (!token && allowLocalWorker && isUnproxiedLocalWorker(req)) {
            return next();
        }

        if (!token) {
            return res.status(401).json({
                error: 'Sign in required. Terminal actions are restricted to the owner account.',
                code: 'AUTH_REQUIRED',
            });
        }

        if (!supabase?.auth?.getUser) {
            return res.status(503).json({
                error: 'Authentication verifier unavailable.',
                code: 'AUTH_UNAVAILABLE',
            });
        }

        try {
            const { data, error } = await supabase.auth.getUser(token);
            if (error || !data?.user) {
                return res.status(401).json({
                    error: 'Session invalid or expired. Please sign in again.',
                    code: 'INVALID_SESSION',
                });
            }

            const email = String(data.user.email || '').trim().toLowerCase();
            if (email !== normalizedOwner) {
                return res.status(403).json({
                    error: `View-only mode: only ${normalizedOwner} can execute trades or change model state.`,
                    code: 'OWNER_ONLY',
                });
            }

            req.ownerUser = data.user;
            return next();
        } catch (err) {
            return res.status(401).json({
                error: err?.message || 'Unable to verify session.',
                code: 'AUTH_ERROR',
            });
        }
    };
}
