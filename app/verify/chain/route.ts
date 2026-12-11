/**
 * Public audit-chain verification endpoint (#36).
 *
 * Deliberately NOT under /api/ or /v1/: robots.txt disallows those prefixes,
 * and this surface must stay crawlable and key-free. Same shared verification
 * module as the audit write path (lib/audit/chain.ts) — no chain math is
 * reimplemented here.
 *
 *   GET  /verify/chain?chain=<urlencoded JSON array>
 *   POST /verify/chain  { "entries": [...] }   (or a bare array body)
 *
 * The caller supplies the segment (entries as returned by the audit API);
 * nothing tenant-owned is exposed by this endpoint itself. Rate limited per
 * IP; payload capped; GET responses are cacheable.
 */
import { NextRequest, NextResponse } from 'next/server';
import { consume } from '@/lib/core/rate-limit';
import { MAX_SEGMENT_BYTES, MAX_SEGMENT_ENTRIES, parseSegment, verifyChainSegment } from '@/lib/audit/chain';

export const dynamic = 'force-dynamic';

const RATE_LIMIT = { scope: 'VERIFY_PUBLIC', limit: 30, windowSeconds: 60 };

function clientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
}

async function verifyAndRespond(entries: unknown[], expectedPrevHead?: string): Promise<NextResponse> {
  const verification = await verifyChainSegment(entries, { expectedPrevHead });
  return NextResponse.json(
    {
      valid: verification.valid,
      checked: verification.checked,
      first_invalid_index: verification.first_invalid_index,
      problems: verification.problems,
      timeline: verification.timeline,
    },
    { status: verification.valid ? 200 : 422 },
  );
}

async function handle(req: NextRequest, raw: unknown): Promise<NextResponse> {
  const limit = await consume({ scope: RATE_LIMIT.scope, identifier: clientIp(req) }, RATE_LIMIT.limit, RATE_LIMIT.windowSeconds);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'rate_limited', message: `Try again in ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { 'retry-after': String(limit.retryAfterSeconds) } },
    );
  }

  const parsed = parseSegment(raw);
  if (!parsed.ok) {
    return NextResponse.json({ error: 'invalid_segment', message: parsed.error }, { status: 400 });
  }
  const response = await verifyAndRespond(parsed.entries);
  if (response.status === 200) {
    response.headers.set('cache-control', 'public, max-age=60');
  }
  return response;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const chain = req.nextUrl.searchParams.get('chain');
  if (!chain) {
    return NextResponse.json(
      {
        error: 'missing_chain',
        message: `Pass ?chain=<urlencoded JSON array of audit entries> (max ${MAX_SEGMENT_ENTRIES} entries / ${MAX_SEGMENT_BYTES} bytes), or POST the same body.`,
      },
      { status: 400 },
    );
  }
  return handle(req, chain);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (contentLength > MAX_SEGMENT_BYTES) {
    return NextResponse.json({ error: 'payload_too_large', message: `Segment exceeds ${MAX_SEGMENT_BYTES} bytes.` }, { status: 413 });
  }
  const body = (await req.json().catch(() => null)) as unknown;
  if (body === null) {
    return NextResponse.json({ error: 'invalid_json', message: 'POST a JSON array of audit entries, or { "entries": [...] }.' }, { status: 400 });
  }
  const raw = Array.isArray(body) ? body : typeof body === 'object' && 'entries' in body ? body.entries : undefined;
  return handle(req, raw);
}
