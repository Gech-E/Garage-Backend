import { Router } from 'express';
import request from 'supertest';
import { buildTestApp } from '../helpers/testApp.js';

const router = Router();
router.get('/id', (req, res) => {
  res.json({ id: req.id });
});
const app = buildTestApp(router);

describe('requestId', () => {
  it('creates a UUID when the caller sends none', async () => {
    const res = await request(app).get('/id');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.id).toBe(res.headers['x-request-id']);
  });

  it('keeps a safe id from the caller', async () => {
    const res = await request(app).get('/id').set('X-Request-Id', 'gateway-abc-123');
    expect(res.headers['x-request-id']).toBe('gateway-abc-123');
  });

  it('replaces an unsafe id from the caller', async () => {
    const res = await request(app).get('/id').set('X-Request-Id', 'bad id\twith<script>');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
