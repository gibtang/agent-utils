import { describe, expect, it } from 'vitest';
import { createHonoApp, type WorkerEnv } from '@/worker/app';
import Tenant from '@/models/v2/Tenant';
import '../helpers/mongodb';

/**
 * DB-backed parity: the v2 tenant signup flow through the Hono worker proves
 * mongoose + the model layer resolve through the worker runtime (in-memory
 * mongod, same pattern as the existing v2 suites).
 */

describe('worker + mongoose runtime parity', () => {
  it('creates a tenant through the worker dispatch and reads it back', async () => {
    const app = createHonoApp(process.env as unknown as WorkerEnv);
    const response = await app.request('https://www.agent-utils.com/v1/tenants', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'worker-parity', owner_email: 'owner@worker.test', plan: 'free' }),
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as { data?: { tenant_id?: string } };
    expect(body.data?.tenant_id).toMatch(/^ten_/);

    const stored = await Tenant.findOne({ tenantId: body.data?.tenant_id }).lean();
    expect(stored?.name).toBe('worker-parity');
  });

  it('reports the mongo connection through /api/health', async () => {
    const app = createHonoApp(process.env as unknown as WorkerEnv);
    const response = await app.request('https://www.agent-utils.com/api/health');
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status?: string; db?: string };
    expect(body.status).toBe('ok');
    expect(['connected', 'disconnected']).toContain(body.db);
  });
});
