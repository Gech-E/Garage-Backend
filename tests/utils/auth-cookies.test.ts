import { Router } from 'express';
import request from 'supertest';
import { clearAuthCookies, setAuthCookies } from '../../src/utils/auth-cookies.js';
import { buildTestApp } from '../helpers/testApp.js';

const router = Router();
router.post('/login', (_req, res) => {
  setAuthCookies(res, {
    accessToken: 'access-value',
    refreshToken: 'refresh-value',
    refreshExpiresAt: new Date(Date.now() + 86_400_000),
  });
  res.status(204).end();
});
router.post('/logout', (_req, res) => {
  clearAuthCookies(res);
  res.status(204).end();
});
const app = buildTestApp(router);

const cookieHeaders = (res: request.Response): string[] => {
  const raw = res.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? (raw as string[]) : [];
};

describe('auth cookies', () => {
  it('sets httpOnly, SameSite=Strict cookies', async () => {
    const res = await request(app).post('/login');
    const [access, refresh] = cookieHeaders(res);

    expect(access).toMatch(/^access_token=access-value;/);
    expect(access).toContain('Max-Age=900'); // 15 minutes
    expect(access).toContain('Path=/;');
    expect(access).toContain('HttpOnly');
    expect(access).toContain('SameSite=Strict');

    expect(refresh).toMatch(/^refresh_token=refresh-value;/);
    expect(refresh).toContain('Path=/api/v1/auth');
    expect(refresh).toContain('HttpOnly');
    expect(refresh).toContain('SameSite=Strict');
  });

  it('clears both cookies on the same paths', async () => {
    const res = await request(app).post('/logout');
    const [access, refresh] = cookieHeaders(res);

    expect(access).toMatch(/^access_token=;.*Path=\/;.*Expires=Thu, 01 Jan 1970/);
    expect(refresh).toMatch(/^refresh_token=;.*Path=\/api\/v1\/auth;.*Expires=Thu, 01 Jan 1970/);
  });
});
