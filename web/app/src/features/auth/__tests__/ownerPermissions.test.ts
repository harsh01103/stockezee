import { describe, expect, it } from 'vitest';
import { OWNER_EMAIL, buildAuthRedirectUrl, isOwnerEmail } from '../authService';

describe('owner permissions', () => {
  it('allows only hajmera011@gmail.com case-insensitively', () => {
    expect(OWNER_EMAIL).toBe('hajmera011@gmail.com');
    expect(isOwnerEmail('hajmera011@gmail.com')).toBe(true);
    expect(isOwnerEmail('  HAJMERA011@GMAIL.COM ')).toBe(true);
    expect(isOwnerEmail('other@gmail.com')).toBe(false);
    expect(isOwnerEmail('')).toBe(false);
    expect(isOwnerEmail(null)).toBe(false);
    expect(isOwnerEmail(undefined)).toBe(false);
  });

  it('normalizes auth redirect URLs cleanly without index.html suffix', () => {
    expect(buildAuthRedirectUrl('https://stockezee.vercel.app', '/')).toBe('https://stockezee.vercel.app/');
    expect(buildAuthRedirectUrl('https://stockezee.vercel.app/', '/index.html')).toBe('https://stockezee.vercel.app/');
    expect(buildAuthRedirectUrl('http://localhost:5173', '')).toBe('http://localhost:5173/');
  });
});
