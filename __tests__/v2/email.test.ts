import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The email module caches its SESv2Client at module scope, and its
// not-configured branch depends on credentials present at module-load/send
// time. Several tests need a fresh module instance with a scrubbed process.env,
// which a static import cannot provide — hence resetModules + dynamic import
// below (this test exercises the module-loading boundary).
const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  clientCalls: [] as unknown[][],
  commandInputs: [] as unknown[],
}));

vi.mock('@aws-sdk/client-sesv2', () => ({
  // Plain function, not vi.fn(): vitest mock functions are not constructable,
  // and the module does `new SESv2Client(...)`.
  SESv2Client: function (config: unknown) {
    mocks.clientCalls.push([config]);
    return { send: mocks.send };
  },
  SendEmailCommand: function (input: unknown) {
    mocks.commandInputs.push(input);
    return input;
  },
}));

const ENV_KEYS = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'EMAIL_FROM'] as const;
let originalEnv: Record<string, string | undefined>;

beforeEach(() => {
  originalEnv = {};
  for (const k of ENV_KEYS) {
    originalEnv[k] = process.env[k];
    delete process.env[k];
  }
  mocks.send.mockReset();
  mocks.clientCalls.length = 0;
  mocks.commandInputs.length = 0;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (originalEnv[k] === undefined) delete process.env[k];
    else process.env[k] = originalEnv[k];
  }
});

describe('v2 email (SESv2)', () => {
  it('returns NOT_CONFIGURED without AWS credentials', async () => {
    vi.resetModules();
    const email = await import("@/lib/v2/email");
    await expect(email.sendRawEmail({ to: 'a@b.c', subject: 's', html: '<p>x</p>' }))
      .resolves.toMatchObject({ ok: false, error: 'NOT_CONFIGURED' });
    await expect(email.sendConfessionEmail({
      to: 'a@b.c', confessionId: 'c1', title: 't', summary: null,
      agentId: 'ag', urgency: 'normal', expiresAt: new Date(), reviewUrl: '/c/1', escalationTier: 0,
    })).resolves.toMatchObject({ ok: false, error: 'NOT_CONFIGURED' });
    expect(mocks.clientCalls).toHaveLength(0);
  });

  it('builds one cached client and sends Simple content via SendEmailCommand', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'key';
    process.env.AWS_SECRET_ACCESS_KEY = 'secret';
    vi.resetModules();
    const email = await import("@/lib/v2/email");
    mocks.send.mockResolvedValue({ MessageId: 'mid-1' });

    const r1 = await email.sendRawEmail({ to: 'a@b.c', subject: 'Sub', html: '<p>hi</p>' });
    expect(r1).toMatchObject({ ok: true, messageId: 'mid-1' });
    expect(mocks.commandInputs[0]).toEqual(expect.objectContaining({
      FromEmailAddress: 'AgentUtils <admin@a2z-soft.co>',
      Destination: { ToAddresses: ['a@b.c'] },
      Content: {
        Simple: {
          Subject: { Data: 'Sub', Charset: 'UTF-8' },
          Body: { Html: { Data: '<p>hi</p>', Charset: 'UTF-8' } },
        },
      },
    }));
    expect(mocks.clientCalls).toHaveLength(1);
    expect(mocks.clientCalls[0]?.[0]).toEqual(expect.objectContaining({
      region: 'eu-north-1',
      credentials: { accessKeyId: 'key', secretAccessKey: 'secret' },
    }));

    // Second send reuses the cached client.
    await email.sendRawEmail({ to: 'd@e.f', subject: 's2', html: '<p>y</p>' });
    expect(mocks.clientCalls).toHaveLength(1);
  });

  it('maps AWS SDK errors to a fail-soft result without throwing', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'key';
    process.env.AWS_SECRET_ACCESS_KEY = 'secret';
    vi.resetModules();
    const email = await import("@/lib/v2/email");
    const throttling = Object.assign(new Error('Too many requests'), { name: 'ThrottlingException' });
    mocks.send.mockRejectedValue(throttling);

    const r = await email.sendRawEmail({ to: 'a@b.c', subject: 's', html: '<p>x</p>' });
    expect(r).toMatchObject({ ok: false, error: 'ThrottlingException' });
  });

  it('respects EMAIL_FROM override', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'key';
    process.env.AWS_SECRET_ACCESS_KEY = 'secret';
    process.env.EMAIL_FROM = 'Custom <no-reply@example.com>';
    vi.resetModules();
    const email = await import("@/lib/v2/email");
    mocks.send.mockResolvedValue({ MessageId: 'm' });

    await email.sendRawEmail({ to: 'a@b.c', subject: 's', html: '<p>x</p>' });
    expect(mocks.commandInputs[0]).toEqual(expect.objectContaining({
      FromEmailAddress: 'Custom <no-reply@example.com>',
    }));
  });

  it('renders escaped HTML and prefixes escalated subjects', async () => {
    vi.resetModules();
    const email = await import("@/lib/v2/email");
    const html = email.renderConfessionEmailHtml({
      to: 'a@b.c', confessionId: 'c1', title: '<b>evil</b>', summary: 'sum',
      agentId: 'ag', urgency: 'high', expiresAt: new Date('2026-01-01T00:00:00Z'), reviewUrl: '/c/1?t=x', escalationTier: 1,
    });
    expect(html).toContain('Escalation: a Confession');
    expect(html).toContain('&lt;b&gt;evil&lt;/b&gt;');
    expect(html).not.toContain('<b>evil</b>');
    expect(email.fromEmail()).toBe('AgentUtils <admin@a2z-soft.co>');
  });
});
