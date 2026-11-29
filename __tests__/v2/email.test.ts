/**
 * Unit tests for lib/v2/email (SESv2).
 *
 * The SDK is mocked at the module boundary. NOTE: the email module caches the
 * SESv2Client at module scope, so tests that exercise the not-configured path
 * must load a FRESH module instance (vi.resetModules + dynamic import) after
 * clearing credentials — a static import would reuse the cached client from a
 * previous load and could never observe the missing-credentials branch.
 */
import { assert, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SendEmailCommand } from '@aws-sdk/client-sesv2';

const { mockSend } = vi.hoisted(() => ({ mockSend: vi.fn() }));

vi.mock('@aws-sdk/client-sesv2', () => ({
  // Classes (not vi.fn()) so the mocks survive vi.resetModules() re-runs of
  // this factory and remain constructable.
  SESv2Client: class {
    send = mockSend;
  },
  SendEmailCommand: class {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  },
}));

const ENV_KEYS = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'SES_FROM_EMAIL'] as const;

let savedEnv: Record<string, string | undefined>;

async function loadModule() {
  return await import('@/lib/v2/email');
}

describe('v2 email (SES)', () => {
  beforeEach(() => {
    savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
    for (const k of ENV_KEYS) delete process.env[k];
    // vi.resetModules + dynamic import: static import cannot work here because
    // the module caches the SESv2 client at load time (see file comment).
    vi.resetModules();
    mockSend.mockReset();
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  it('returns NOT_CONFIGURED when credentials are missing', async () => {
    const mod = await loadModule();
    const res = await mod.sendConfessionEmail({
      to: 'owner@example.com',
      confessionId: 'c1',
      title: 'T',
      summary: null,
      agentId: 'a1',
      urgency: 'normal',
      expiresAt: new Date('2026-01-01T00:00:00Z'),
      reviewUrl: 'https://x/c/1',
      escalationTier: 0,
    });
    expect(res).toMatchObject({ ok: false, error: 'NOT_CONFIGURED' });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('sends Simple content and returns the SES MessageId', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'k';
    process.env.AWS_SECRET_ACCESS_KEY = 's';
    mockSend.mockResolvedValue({ MessageId: 'ses-123' });

    const mod = await loadModule();
    const res = await mod.sendConfessionEmail({
      to: 'owner@example.com',
      confessionId: 'c1',
      title: 'Title <b>',
      summary: 'hi',
      agentId: 'a1',
      urgency: 'blocking',
      expiresAt: new Date('2026-01-01T12:34:00Z'),
      reviewUrl: 'https://x/c/1?t=ct_x',
      escalationTier: 1,
    });

    expect(res).toMatchObject({ ok: true, messageId: 'ses-123' });
    expect(mockSend).toHaveBeenCalledTimes(1);
    // Mock sends back the SendEmailCommand instance itself; read its typed input.
    const cmd = (mockSend.mock.calls[0][0] as SendEmailCommand).input;
    // Narrow once; the module under test is expected to always populate these.
    assert(cmd.Destination && cmd.Content?.Simple?.Body?.Html && cmd.Content.Simple.Body.Text);
    expect(cmd.FromEmailAddress).toBe('AgentUtils <admin@a2z-soft.co>');
    expect(cmd.Destination.ToAddresses).toEqual(['owner@example.com']);
    expect(cmd.Content.Simple.Subject).toEqual({ Data: '[Escalated] Review requested: Title <b>', Charset: 'UTF-8' });
    expect(cmd.Content.Simple.Body.Html.Data).toContain('&lt;b&gt;');
    expect(cmd.Content.Simple.Body.Text.Data).not.toContain('<');
  });

  it('maps SDK errors to a fail-soft result', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'k';
    process.env.AWS_SECRET_ACCESS_KEY = 's';
    mockSend.mockRejectedValue(Object.assign(new Error('boom'), { name: 'ThrottlingException', $metadata: { httpStatusCode: 429 } }));

    const mod = await loadModule();
    const res = await mod.sendRawEmail({ to: 'x@example.com', subject: 's', html: '<p>hi</p>' });
    expect(res).toEqual({ ok: false, error: 'boom', status: 429 });
  });
});
