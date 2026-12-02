import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { authRouter } from '../routes/auth.js';

async function withServer(supabaseMock, fn) {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRouter(supabaseMock));
    const server = await new Promise(resolve => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    const base = `http://127.0.0.1:${addr.port}`;
    try {
        await fn(base);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
}

test('POST /api/auth/register creates confirmed account, blocks weak password & duplicates', async () => {
    const created = [];
    const mockSupabase = {
        auth: {
            admin: {
                async createUser({ email, password, email_confirm, user_metadata }) {
                    if (created.some(u => u.email === email)) {
                        return { data: { user: null }, error: { message: 'User already registered' } };
                    }
                    const u = { id: `u-${created.length + 1}`, email, password, email_confirm, user_metadata };
                    created.push(u);
                    return { data: { user: u }, error: null };
                }
            }
        }
    };

    await withServer(mockSupabase, async (base) => {
        const reserved = await fetch(`${base}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Test', email: 'HAJMERA011@gmail.com', password: 'ValidPass123!' })
        });
        assert.equal(reserved.status, 403);
        assert.equal(created.length, 0);

        // Weak password rejected
        const weak = await fetch(`${base}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Test', email: 'weak@example.com', password: 'password' })
        });
        assert.equal(weak.status, 400);

        // Valid registration succeeds and sets autoConfirmed
        const ok = await fetch(`${base}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'bakasur', email: 'bla@gmail.com', password: 'Abc@12345' })
        });
        assert.equal(ok.status, 201);
        const body = await ok.json();
        assert.equal(body.ok, true);
        assert.equal(body.autoConfirmed, true);
        assert.equal(created[0].email_confirm, true);
        assert.equal(created[0].user_metadata.username, 'bakasur');

        // Duplicate returns 409 exists
        const dup = await fetch(`${base}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'bakasur', email: 'bla@gmail.com', password: 'Abc@12345' })
        });
        assert.equal(dup.status, 409);
        const dupBody = await dup.json();
        assert.equal(dupBody.code, 'exists');
    });
});
