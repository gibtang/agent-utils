/**
 * AgentUtils v2 — email delivery (AWS SES v2).
 *
 * Thin, fail-soft wrapper. SES is the only email provider; AWS_ACCESS_KEY_ID
 * and AWS_SECRET_ACCESS_KEY must be set in the deployment environment
 * (AWS_REGION defaults to eu-north-1). Missing credentials return
 * `{ ok: false, error: 'NOT_CONFIGURED' }` so callers (the tick engine) can
 * record a failed attempt without throwing — Confession creation never
 * depends on email being available.
 *
 * The client is lazily constructed inside getSesClient() so a missing config
 * (e.g. local dev without credentials) does not crash module load, and so the
 * @aws-sdk/client-sesv2 bundle stays out of cold paths until first use.
 */
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import type { ConfessionUrgency } from '@/models/v2/Confession';

export interface SesSendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  status?: number;
}

const REGION = process.env.AWS_REGION || 'eu-north-1';

let cachedClient: SESv2Client | null = null;

/** Lazily build the SESv2 client. Returns null if not configured. */
export function getSesClient(): SESv2Client | null {
  const keyId = process.env.AWS_ACCESS_KEY_ID;
  const secret = process.env.AWS_SECRET_ACCESS_KEY;
  if (!keyId || !secret) return null;
  if (!cachedClient) {
    cachedClient = new SESv2Client({
      region: REGION,
      credentials: { accessKeyId: keyId, secretAccessKey: secret },
    });
  }
  return cachedClient;
}

/** Verified sender (`EMAIL_FROM`, falling back to the verified a2z-soft.co identity). */
export function fromEmail(): string {
  return process.env.EMAIL_FROM || 'AgentUtils <admin@a2z-soft.co>';
}

function urgencyLabel(u: ConfessionUrgency): string {
  switch (u) {
    case 'blocking':
      return 'Blocking';
    case 'high':
      return 'High';
    case 'normal':
  }
  return 'Normal';
}

export interface ConfessionEmailInput {
  to: string;
  confessionId: string;
  title: string;
  summary: string | null;
  agentId: string;
  urgency: ConfessionUrgency;
  expiresAt: Date;
  reviewUrl: string; // /c/{id}?t=ct_... — opaque, no sensitive content
  escalationTier: number; // 0 = initial, 1 = escalation reminder
}

/** Render the Confession review email as self-contained HTML. */
export function renderConfessionEmailHtml(input: ConfessionEmailInput): string {
  const expiry = input.expiresAt.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const heading = input.escalationTier > 0 ? 'Escalation: a Confession is still awaiting your review' : 'A Confession needs your review';
  const sub = input.escalationTier > 0
    ? 'This was not reviewed within the response window and is being escalated to you again.'
    : 'An agent has surfaced an action that requires a human decision.';
  return `<!DOCTYPE html>
<html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;max-width:560px;margin:0 auto;padding:24px;">
  <h2 style="margin:0 0 8px;">${heading}</h2>
  <p style="margin:0 0 20px;color:#475569;">${sub}</p>
  <table style="width:100%;border-collapse:collapse;font-size:14px;">
    <tr><td style="padding:6px 0;color:#64748b;width:120px;">Title</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(input.title)}</td></tr>
    <tr><td style="padding:6px 0;color:#64748b;">Requesting agent</td><td style="padding:6px 0;">${escapeHtml(input.agentId)}</td></tr>
    <tr><td style="padding:6px 0;color:#64748b;">Urgency</td><td style="padding:6px 0;">${escapeHtml(urgencyLabel(input.urgency))}</td></tr>
    <tr><td style="padding:6px 0;color:#64748b;">Respond by</td><td style="padding:6px 0;">${expiry}</td></tr>
  </table>
  ${input.summary ? `<p style="margin:16px 0;padding:12px;background:#f1f5f9;border-radius:6px;white-space:pre-wrap;">${escapeHtml(input.summary)}</p>` : ''}
  <p style="margin:24px 0;">
    <a href="${escapeHtml(input.reviewUrl)}" style="display:inline-block;background:#0f172a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;">Review and respond</a>
  </p>
  <p style="margin:24px 0 0;font-size:12px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:12px;">
    This link is private to you, expires after 24 hours, and works only for this Confession. If you did not expect this email, you can safely ignore it.
  </p>
</body></html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ConfessionEmailResult extends SesSendResult {
  html: string;
  subject: string;
}

interface AwsErrorShape {
  name?: string;
  message?: string;
  $metadata?: { httpStatusCode?: number };
}

function describeAwsError(e: unknown): string {
  if (e instanceof Error) {
    const aws = e as Error & AwsErrorShape;
    return aws.name ?? e.message;
  }
  return 'UNKNOWN';
}

/**
 * Send a pre-rendered HTML email. Never throws. Used by the tick engine to
 * send the stable snapshot stored on the NotificationJob (so retries send
 * byte-identical content, including the original embedded reviewer token).
 */
export async function sendRawEmail(args: { to: string; subject: string; html: string }): Promise<SesSendResult> {
  const client = getSesClient();
  if (!client) return { ok: false, error: 'NOT_CONFIGURED' };
  try {
    const res = await client.send(new SendEmailCommand({
      FromEmailAddress: fromEmail(),
      Destination: { ToAddresses: [args.to] },
      ReplyToAddresses: [fromEmail()],
      Content: {
        Simple: {
          Subject: { Data: args.subject, Charset: 'UTF-8' },
          Body: {
            Html: { Data: args.html, Charset: 'UTF-8' },
          },
        },
      },
    }));
    return { ok: true, messageId: res?.MessageId };
  } catch (e) {
    return { ok: false, error: describeAwsError(e) };
  }
}

/** Send a Confession review email. Never throws; always returns a result. */
export async function sendConfessionEmail(input: ConfessionEmailInput): Promise<ConfessionEmailResult> {
  const subject =
    input.escalationTier > 0
      ? `[Escalated] Review requested: ${input.title}`
      : `Review requested: ${input.title}`;
  const html = renderConfessionEmailHtml(input);

  const client = getSesClient();
  if (!client) {
    return { ok: false, error: 'NOT_CONFIGURED', html, subject };
  }
  try {
    const res = await client.send(new SendEmailCommand({
      FromEmailAddress: fromEmail(),
      Destination: { ToAddresses: [input.to] },
      ReplyToAddresses: [fromEmail()],
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: {
            Html: { Data: html, Charset: 'UTF-8' },
          },
        },
      },
    }));
    return { ok: true, messageId: res?.MessageId, html, subject };
  } catch (e) {
    return { ok: false, error: describeAwsError(e), html, subject };
  }
}
