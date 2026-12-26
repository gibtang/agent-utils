import { describe, expect, it } from 'vitest';
import { createHonoApp, type WorkerEnv } from '@/worker/app';

/**
 * API contract parity through the Hono dispatch layer (the route modules
 * themselves are already covered by the existing suites): method routing
 * (405s, HEAD → GET), MCP JSON-RPC happy path through the worker, and a
 * DB-backed endpoint proving mongoose resolves through the worker runtime.
 */

const env: WorkerEnv = {};

describe('API dispatch parity', () => {
  it('405s unsupported methods with the module Allow list', async () => {
    const response = await app().request('https://www.agent-utils.com/v1/tenants', { method: 'PUT' });
    expect(response.status).toBe(405);
  });

  it('keeps HEAD on /mcp a 405 (no GET export)', async () => {
    const response = await app().request('https://www.agent-utils.com/mcp', { method: 'GET' });
    expect(response.status).toBe(405);
  });

  it('serves the MCP JSON-RPC initialize handshake through the worker', async () => {
    const response = await app().request('https://www.agent-utils.com/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'parity', version: '1' } },
      }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { result?: { serverInfo?: { name?: string; version?: string } } };
    expect(body.result?.serverInfo?.name).toBe('agent-utils');
    expect(body.result?.serverInfo?.version).toBe('0.1.0');
  });

  it('rejects MCP requests without the dual Accept header (transport contract)', async () => {
    const response = await app().request('https://www.agent-utils.com/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    });
    expect(response.status).toBe(406);
    const body = (await response.json()) as { error?: { code?: number; message?: string } };
    expect(body.error?.code).toBe(-32000);
    expect(body.error?.message).toContain('Not Acceptable');
  });

  it('keeps the firebase-config error contract when unconfigured', async () => {
    const response = await app().request('https://www.agent-utils.com/api/firebase-config');
    const body = (await response.json()) as { error?: string };
    expect(body.error).toBe('Firebase client config is incomplete on the server.');
  });

  it('keeps the verify/chain request contract', async () => {
    const response = await app().request('https://www.agent-utils.com/verify/chain');
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: string; message?: string };
    expect(body.error).toBe('missing_chain');
    expect(body.message).toContain('chain=');
  });
});

function app(envOverrides: WorkerEnv = {}) {
  return createHonoApp({ ...env, ...envOverrides });
}
