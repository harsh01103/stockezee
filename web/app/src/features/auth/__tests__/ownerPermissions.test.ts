import { describe, expect, it } from 'vitest';
import { OWNER_EMAIL, isOwnerEmail } from '../authService';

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
});
