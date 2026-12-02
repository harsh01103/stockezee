import { afterEach, expect, it, vi } from 'vitest';
import axios from 'axios';

afterEach(() => vi.unstubAllGlobals());

it('keeps reads and owner retries available after an API returns 401', async () => {
  const events = new EventTarget();
  const prompt = vi.fn();
  events.addEventListener('terminal-owner-login', prompt);
  const network = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }));
  const browser = { location: { href: 'https://example.test/', origin: 'https://example.test' },
    fetch: network, dispatchEvent: events.dispatchEvent.bind(events) };
  vi.stubGlobal('window', browser);
  await import('./apiAuthGuard');

  await browser.fetch('/api/profile');
  expect(prompt).not.toHaveBeenCalled();
  await browser.fetch('/api/ledger/trade', { method: 'POST' });
  expect(prompt).toHaveBeenCalledTimes(1);
  expect((await browser.fetch('/api/ledger')).status).toBe(200);
  const adapter = vi.fn(async config => ({ config, status: 200, statusText: 'OK', headers: {}, data: {} }));
  await axios.post('/api/equity-terminal/order', {}, { adapter });
  expect(adapter).toHaveBeenCalledOnce();
});
