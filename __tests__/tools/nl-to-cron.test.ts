/**
 * #35 — NL-to-cron test corpus.
 *
 * Acceptance: ≥90% of a 30-phrase test set (weekdays, timezones, intervals,
 * day-of-month edge cases) produce correct expressions. This corpus asserts
 * every phrase exactly, plus timezone handling and next-run computation.
 */
import { describe, it, expect } from 'vitest';
import { parseNaturalCron } from '@/lib/tools/cron/nl-to-cron';
import { nextRuns, parseCronExpression, isValidTimeZone } from '@/lib/tools/cron/cron';

// 30-phrase corpus: [phrase, expected expression, expected tz (null = none)]
const CORPUS: Array<[string, string, string | null]> = [
  ['every minute', '* * * * *', null],
  ['every hour', '0 * * * *', null],
  ['hourly', '0 * * * *', null],
  ['every day', '0 0 * * *', null],
  ['daily', '0 0 * * *', null],
  ['every day at 9am', '0 9 * * *', null],
  ['every day at 9:30am', '30 9 * * *', null],
  ['every weekday at 9am', '0 9 * * 1-5', null],
  ['every weekday at 5:30pm', '30 17 * * 1-5', null],
  ['every monday at 9am', '0 9 * * 1', null],
  ['every monday and friday at noon', '0 12 * * 1,5', null],
  ['every saturday and sunday at 10am', '0 10 * * 0,6', null],
  ['every sunday', '0 0 * * 0', null],
  ['weekly on monday at 9am', '0 9 * * 1', null],
  ['every 5 minutes', '*/5 * * * *', null],
  ['every 15 minutes', '*/15 * * * *', null],
  ['every 2 hours', '0 */2 * * *', null],
  ['every 6 hours', '0 */6 * * *', null],
  ['every month on the 1st at 9am', '0 9 1 * *', null],
  ['on the 15th of every month at noon', '0 12 15 * *', null],
  ['first day of month at 9am', '0 9 1 * *', null],
  ['every january 1st at 9am', '0 9 1 1 *', null],
  ['at 08:00 every day', '0 8 * * *', null],
  ['every day at 17:00', '0 17 * * *', null],
  ['every hour at :30', '30 * * * *', null],
  ['every friday at 4:30pm', '30 16 * * 5', null],
  ['every weekday at 9am ET', '0 9 * * 1-5', 'America/New_York'],
  ['every weekday at 9am in america/new_york', '0 9 * * 1-5', 'America/New_York'],
  ['every monday and friday at 17:00 in UTC', '0 17 * * 1,5', 'UTC'],
  ['every 10 minutes from 9am to 5pm', '*/10 9-17 * * *', null],
];

describe('NL-to-cron corpus (30 phrases)', () => {
  it('maps every phrase to the exact expression', () => {
    const results = CORPUS.map(([phrase, expectedExpr, expectedTz]) => {
      const r = parseNaturalCron(phrase);
      return { phrase, expectedExpr, expectedTz, r };
    });
    const correct = results.filter(({ r, expectedExpr, expectedTz }) => r.ok && r.expr === expectedExpr && r.tz === expectedTz);
    // Per-phrase report so a failure names the phrase.
    for (const item of results) {
      expect(item.r.ok, `phrase "${item.phrase}" should parse`).toBe(true);
      if (item.r.ok) {
        expect(item.r.expr, `phrase "${item.phrase}"`).toBe(item.expectedExpr);
        expect(item.r.tz, `phrase "${item.phrase}" timezone`).toBe(item.expectedTz);
      }
    }
    // Acceptance threshold (#35): at least 90% of the corpus correct.
    expect(correct.length / results.length).toBeGreaterThanOrEqual(0.9);
    expect(correct.length).toBe(CORPUS.length);
  });

  it('explains the schedule in plain English', () => {
    const r = parseNaturalCron('every weekday at 9am ET');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.explanation).toContain('weekdays');
      expect(r.explanation).toContain('America/New_York');
    }
  });

  it('warns on day-of-month + weekday combination', () => {
    const r = parseNaturalCron('on the 1st of every month on monday at 9am');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.expr).toBe('0 9 1 * 1');
      expect(r.warnings.some((w) => w.includes('EITHER'))).toBe(true);
    }
  });

  it('anchors hour steps at the window start instead of dropping the step', () => {
    const r = parseNaturalCron('every 3 hours from 9am to 5pm');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.expr).toBe('0 9-17/3 * * *');
      expect(r.explanation).toContain('every 3 hours');
      expect(r.explanation).toContain('between hours 9 and 17');
    }
  });

  it('treats a trailing "in <month>" as a month, not a timezone', () => {
    const r = parseNaturalCron('every day at 9am in December');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.expr).toBe('0 9 * 12 *');
      expect(r.tz).toBe(null);
    }
  });
});

describe('explicit errors instead of guessed schedules', () => {
  it('rejects sub-minute intervals', () => {
    const r = parseNaturalCron('every 30 seconds');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('one minute');
  });

  it('rejects unknown words rather than ignoring them', () => {
    const r = parseNaturalCron('every morning at 6am');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('morning');
  });

  it('rejects an unknown timezone', () => {
    const r = parseNaturalCron('every day at 9am in mars/olympus');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('timezone');
  });

  it('rejects an unparsable phrase', () => {
    const r = parseNaturalCron('whenever it feels right');
    expect(r.ok).toBe(false);
  });
});

describe('cron expression parsing', () => {
  it('accepts standard 5-field syntax', () => {
    expect(parseCronExpression('*/5 9-17 1,15 * 1-5').ok).toBe(true);
    expect(parseCronExpression('0 0 * * 7').ok).toBe(true); // 7 == Sunday
  });

  it('matches Sunday inside dow ranges that end at 7', () => {
    // Anchor: 2026-12-11 is a Friday. "5-7" = Fri, Sat, and Sunday (7 == 0).
    const friToSun = nextRuns('0 9 * * 5-7', { from: new Date('2026-12-11T00:00:01Z'), tz: 'UTC', count: 4 });
    expect(friToSun.ok).toBe(true);
    if (friToSun.ok) {
      expect(friToSun.runs.map((r) => r.slice(0, 10))).toEqual([
        '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-18',
      ]);
    }
    // Mon–Sun ("1-7") must include Sunday as well.
    const monToSun = nextRuns('0 0 * * 1-7', { from: new Date('2026-12-11T00:00:01Z'), tz: 'UTC', count: 4 });
    expect(monToSun.ok).toBe(true);
    if (monToSun.ok) {
      expect(monToSun.runs.map((r) => r.slice(0, 10))).toEqual([
        '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15',
      ]);
    }
  });

  it('rejects malformed expressions', () => {
    expect(parseCronExpression('0 9 * *').ok).toBe(false); // 4 fields
    expect(parseCronExpression('*/0 * * * *').ok).toBe(false); // zero step
    expect(parseCronExpression('61 * * * *').ok).toBe(false); // minute range
    expect(parseCronExpression('0 9 32 * *').ok).toBe(false); // dom range
    expect(parseCronExpression('5/10 * * * *').ok).toBe(false); // step needs * or range
  });

  it('validates timezone names', () => {
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Not/A_Zone')).toBe(false);
  });
});

describe('nextRuns', () => {
  // Anchor: 2026-12-11 is a Friday (UTC).
  const from = new Date('2026-12-11T00:00:01Z');

  it('computes simple hourly runs in UTC', () => {
    const r = nextRuns('0 * * * *', { from, tz: 'UTC' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.runs).toEqual([
        '2026-12-11T01:00:00Z',
        '2026-12-11T02:00:00Z',
        '2026-12-11T03:00:00Z',
        '2026-12-11T04:00:00Z',
        '2026-12-11T05:00:00Z',
      ]);
    }
  });

  it('skips weekends for weekday schedules', () => {
    // 2026-12-11 is Friday; next runs should be Mon 14th, Tue 15th…
    const r = nextRuns('0 9 * * 1-5', { from: new Date('2026-12-11T12:00:01Z'), tz: 'UTC' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.runs[0]).toBe('2026-12-14T09:00:00Z');
      expect(r.runs[1]).toBe('2026-12-15T09:00:00Z');
      expect(r.runs).toHaveLength(5);
    }
  });

  it('renders offsets for non-UTC timezones', () => {
    // Winter: New York is UTC-5.
    const r = nextRuns('0 9 * * *', { from, tz: 'America/New_York' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.runs[0]).toBe('2026-12-11T09:00:00-05:00');
      // UTC equivalent of the same instant.
      expect(new Date(r.runs[0]).toISOString()).toBe('2026-12-11T14:00:00.000Z');
    }
  });

  it('handles DST transitions via the platform', () => {
    // US DST 2026 starts Sun Mar 8, 2026. 9am local stays 9am; offset flips.
    const before = nextRuns('0 9 * * *', { from: new Date('2026-03-07T00:00:01Z'), tz: 'America/New_York', count: 3 });
    expect(before.ok).toBe(true);
    if (before.ok) {
      expect(before.runs[0]).toBe('2026-03-07T09:00:00-05:00');
      expect(before.runs).toContain('2026-03-09T09:00:00-04:00'); // Monday after the jump
    }
  });

  it('runs schedules inside a spring-forward gap at the end of the gap', () => {
    // Europe/Berlin 2026: 02:00 CET -> 03:00 CEST on Sun Mar 29, so wall
    // times 02:00-02:59 do not exist that night. The scheduled run fires
    // once, at the gap end (as Vixie cron does when it catches up), and the
    // schedule resumes normally the next day.
    const r = nextRuns('30 2 * * *', { from: new Date('2026-03-29T00:00:00+01:00'), tz: 'Europe/Berlin', count: 3 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.runs[0]).toBe('2026-03-29T03:00:00+02:00');
      expect(r.runs[1]).toBe('2026-03-30T02:30:00+02:00');
      expect(r.runs).toHaveLength(3);
    }
  });

  it('fires a gap-start schedule at the gap end exactly once', () => {
    // 02:00 is the first nonexistent wall minute; 03:00 the first real one.
    const r = nextRuns('0 2 * * *', { from: new Date('2026-03-29T00:00:00+01:00'), tz: 'Europe/Berlin', count: 2 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.runs[0]).toBe('2026-03-29T03:00:00+02:00');
      expect(r.runs[1]).toBe('2026-03-30T02:00:00+02:00');
    }
  });

  it('leaves post-transition times on a spring-forward day untouched', () => {
    // 03:30 exists on Mar 29 (CEST); it must render at its own time, not be
    // pulled into gap handling.
    const r = nextRuns('30 3 * * *', { from: new Date('2026-03-29T00:00:00+01:00'), tz: 'Europe/Berlin', count: 2 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.runs[0]).toBe('2026-03-29T03:30:00+02:00');
      expect(r.runs[1]).toBe('2026-03-30T03:30:00+02:00');
    }
  });

  it('fires twice during a fall-back repeated hour', () => {
    // Europe/Berlin 2026: 03:00 CEST -> 02:00 CET on Sun Oct 25, so wall
    // times 02:00-02:59 occur twice that night, first at +02:00 then +01:00.
    const r = nextRuns('30 2 * * *', { from: new Date('2026-10-24T22:00:01Z'), tz: 'Europe/Berlin', count: 4 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.runs[0]).toBe('2026-10-25T02:30:00+02:00');
      expect(r.runs[1]).toBe('2026-10-25T02:30:00+01:00');
      expect(r.runs[2]).toBe('2026-10-26T02:30:00+01:00');
    }
  });

  it('matches either dom or dow when both are restricted (Vixie cron)', () => {
    // Midnight on the 1st OR on Mondays: from Fri 2026-12-11 the next matches
    // are Mon 14 (dow) and Tue 1 Jan (dom).
    const r = nextRuns('0 0 1 * 1', { from: new Date('2026-12-11T12:00:01Z'), tz: 'UTC', count: 3 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.runs[0]).toBe('2026-12-14T00:00:00Z');
      expect(r.runs[1]).toBe('2026-12-21T00:00:00Z');
      expect(r.runs[2]).toBe('2026-12-28T00:00:00Z');
    }
  });

  it('reports never-firing schedules', () => {
    // Feb 31st never exists.
    const r = nextRuns('0 0 31 2 *', { from, tz: 'UTC' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('never fires');
  });

  it('rejects an invalid expression', () => {
    expect(nextRuns('0 9 * *', { from }).ok).toBe(false);
    expect(nextRuns('99 * * * *', { from }).ok).toBe(false);
  });
});
