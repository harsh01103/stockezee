import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createOwnerGuard } from '../services/ownerAuth.js';
import { equityTerminalRouter } from '../routes/equityTerminal.js';
import { researchBriefRouter } from '../routes/researchBrief.js';

function createMockSupabase(tokenToEmail) {
    return {
        auth: {
            async getUser(token) {
                const email = tokenToEmail[token];
                if (!email) return { data: { user: null }, error: { message: 'Invalid token' } };
                return { data: { user: { id: `id-${email}`, email_confirmed_at: "2026-01-01", email } }, error: null };
            },
        },
    };
}

async function withApp(app, fn) {
    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = server.address();
    try {
        await fn(`http://127.0.0.1:${port}`);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
}

test('createOwnerGuard enforces owner email on strict routes and allows view-only GETs', async () => {
    const mockSupabase = createMockSupabase({
        'owner-tok': 'HAJMERA011@gmail.com',
        'guest-tok': 'guest@example.com',
    });

    const app = express();
    app.use(express.json());
    app.use('/api/equity-terminal', equityTerminalRouter(mockSupabase));
    app.use('/api/research', researchBriefRouter(mockSupabase));

    await withApp(app, async (base) => {
        // Public viewer GET remains accessible without auth
        const stateRes = await fetch(`${base}/api/equity-terminal/state`);
        assert.equal(stateRes.status, 200);

        // Mutations without token -> 401
        for (const [method, url, body] of [
            ['POST', '/api/equity-terminal/order', { symbol: 'RELIANCE', action: 'BUY', qty: 1 }],
            ['POST', '/api/equity-terminal/arm', { symbol: 'RELIANCE', entryTrigger: 2500 }],
            ['POST', '/api/equity-terminal/close/fake-id', {}],
            ['DELETE', '/api/equity-terminal/pending/fake-id', null],
            ['POST', '/api/equity-terminal/flatten', {}],
            ['POST', '/api/equity-terminal/reset', {}],
            ['POST', '/api/equity-terminal/settings', { autoTradePreMarket: true }],
            ['POST', '/api/equity-terminal/premarket/run', {}],
            ['POST', '/api/research/premarket/run', {}],
        ]) {
            const unauth = await fetch(`${base}${url}`, {
                method,
                headers: body ? { 'Content-Type': 'application/json' } : undefined,
                body: body ? JSON.stringify(body) : undefined,
            });
            assert.equal(unauth.status, 401, `${method} ${url} should reject unauthenticated client`);

            const guest = await fetch(`${base}${url}`, {
                method,
                headers: {
                    ...(body ? { 'Content-Type': 'application/json' } : {}),
                    Authorization: 'Bearer guest-tok',
                },
                body: body ? JSON.stringify(body) : undefined,
            });
            assert.equal(guest.status, 403, `${method} ${url} should return 403 for non-owner email`);
        }

        // Verified owner succeeds past auth check (settings update returns 200)
        const ownerRes = await fetch(`${base}/api/equity-terminal/settings`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: 'Bearer owner-tok',
            },
            body: JSON.stringify({ maxOpenPositions: 5 }),
        });
        assert.equal(ownerRes.status, 200);
    });
});

test('createOwnerGuard allowLocalWorker requires worker credentials and rejects forwarded worker requests', async (t) => {
    const old = process.env.TERMINAL_WORKER_TOKEN;
    process.env.TERMINAL_WORKER_TOKEN = 'test-worker-secret';
    t.after(() => {
        if (old === undefined) delete process.env.TERMINAL_WORKER_TOKEN;
        else process.env.TERMINAL_WORKER_TOKEN = old;
    });
    const mockSupabase = createMockSupabase({
        'owner-tok': 'hajmera011@gmail.com',
        'guest-tok': 'other@gmail.com',
    });

    const app = express();
    app.use(express.json());
    app.post('/api/ledger/trade', createOwnerGuard(mockSupabase, { allowLocalWorker: true }), (_req, res) => {
        res.json({ ok: true });
    });

    await withApp(app, async (base) => {
        // Direct loopback call from Python runner (no worker credential) -> 401
        const workerRes = await fetch(`${base}/api/ledger/trade`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'OPEN' }),
        });
        assert.equal(workerRes.status, 401);
        const trusted = await fetch(`${base}/api/ledger/trade`, {
            method: 'POST', headers: { 'X-Terminal-Worker-Token': 'test-worker-secret' },
        });
        assert.equal(trusted.status, 200);

        // Proxied request (e.g. Caddy X-Forwarded-For) without token -> 401
        const proxiedRes = await fetch(`${base}/api/ledger/trade`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': '203.0.113.9',
                'X-Forwarded-Proto': 'https',
                'X-Terminal-Worker-Token': 'test-worker-secret',
            },
            body: JSON.stringify({ action: 'OPEN' }),
        });
        assert.equal(proxiedRes.status, 401);

        // Browser origin request without token -> 401
        const originRes = await fetch(`${base}/api/ledger/trade`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Origin: 'https://stockezee.in',
            },
            body: JSON.stringify({ action: 'OPEN' }),
        });
        assert.equal(originRes.status, 401);

        // Proxied request with non-owner JWT -> 403
        const guestProxiedRes = await fetch(`${base}/api/ledger/trade`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': '203.0.113.9',
                Authorization: 'Bearer guest-tok',
            },
            body: JSON.stringify({ action: 'OPEN' }),
        });
        assert.equal(guestProxiedRes.status, 403);

        // Proxied request with owner JWT -> 200
        const ownerProxiedRes = await fetch(`${base}/api/ledger/trade`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': '203.0.113.9',
                Authorization: 'Bearer owner-tok',
            },
            body: JSON.stringify({ action: 'OPEN' }),
        });
        assert.equal(ownerProxiedRes.status, 200);
    });
});
