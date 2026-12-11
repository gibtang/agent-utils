/**
 * Minimal 5-field cron engine for the cron-builder microtool (#35).
 *
 * Supports the field syntax the generator emits and the syntax people paste
 * from crontab.guru: star, star-slash-n, ranges (a-b), stepped ranges
 * (a-b/n), comma lists, and single values. Day-of-month and day-of-week
 * follow standard Vixie cron semantics: when both are restricted, a day
 * matches if EITHER field matches.
 *
 * `nextRuns` walks wall-clock time in the requested IANA timezone using Intl,
 * so DST transitions are handled by the platform rather than by offset math.
 */

export interface CronFields {
  minute: string;
  hour: string;
  dom: string;
  month: string;
  dow: string;
}

const CRON_FIELD_ORDER = ['minute', 'hour', 'dom', 'month', 'dow'] as const;
export type CronField = (typeof CRON_FIELD_ORDER)[number];

const FIELD_RANGES: Record<CronField, [number, number]> = {
  minute: [0, 59],
  hour: [0, 23],
  dom: [1, 31],
  month: [1, 12],
  dow: [0, 7],
};

/** Validate one field against its range and supported syntax. Returns an error message or null. */
function validateField(field: CronField, value: string): string | null {
  const [lo, hi] = FIELD_RANGES[field];
  for (const part of value.split(',')) {
    let range = part;
    if (part.includes('/')) {
      const [rawRange, step] = part.split('/');
      if (!/^\d+$/.test(step) || Number(step) < 1) return `"${field}" step must be a positive integer.`;
      if (rawRange !== '*' && !rawRange.includes('-')) return `"${field}" step syntax needs "*" or a range before "/".`;
      range = rawRange === '*' ? `${lo}-${hi}` : rawRange;
    }
    if (range === '*') continue;
    if (!range.includes('-')) {
      const n = Number(range);
      // dow accepts 7 as an alias for Sunday (0).
      if (!/^\d+$/.test(range) || n < lo || n > hi) return `"${field}" values must be between ${lo} and ${hi}.`;
      continue;
    }
    const [a, b] = range.split('-').map(Number);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < lo || b > hi || a > b) {
      return `"${field}" values must be between ${lo} and ${hi}.`;
    }
  }
  return null;
}

/** Parse and validate a 5-field cron expression. Returns fields or an error message. */
export function parseCronExpression(expr: string): { ok: true; fields: CronFields } | { ok: false; error: string } {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) {
    return { ok: false, error: 'A cron expression needs exactly 5 fields: minute hour day-of-month month day-of-week.' };
  }
  const fields = { minute: parts[0], hour: parts[1], dom: parts[2], month: parts[3], dow: parts[4] };
  for (const field of CRON_FIELD_ORDER) {
    const err = validateField(field, fields[field]);
    if (err) return { ok: false, error: err };
  }
  return { ok: true, fields };
}

/** Match one cron field part against a numeric value. `floor` is the field's natural start (0 for minute/hour/dow, 1 for dom/month). */
function matchPart(part: string, value: number, floor: number): boolean {
  let range = part;
  let step = 1;
  if (part.includes('/')) {
    const [rawRange, stepRaw] = part.split('/');
    step = Number(stepRaw);
    range = rawRange === '*' ? `${floor}-999` : rawRange;
  }
  if (range === '*') return true;
  if (!range.includes('-')) {
    const n = Number(range);
    return value === n || (range === '7' && value === 0); // dow: 7 == Sunday
  }
  const [a, b] = range.split('-').map(Number);
  if (value < a || value > b) {
    // dow: 7 is an alias for Sunday, which the calendar renders as 0 — a
    // range ending at 7 (e.g. "5-7" = Fri–Sun) must still match Sunday.
    if (b === 7 && value === 0) return (7 - a) % step === 0;
    return false;
  }
  return (value - a) % step === 0;
}

export function cronMatches(fields: CronFields, parts: { minute: number; hour: number; dom: number; month: number; dow: number }): boolean {
  const domRestricted = fields.dom !== '*';
  const dowRestricted = fields.dow !== '*';
  const domMatch = domRestricted && matchPart(fields.dom, parts.dom, 1);
  const dowMatch = dowRestricted && matchPart(fields.dow, parts.dow, 0);
  if (domRestricted && dowRestricted && !(domMatch || dowMatch)) return false;
  if (domRestricted && !dowRestricted && !domMatch) return false;
  if (!domRestricted && dowRestricted && !dowMatch) return false;
  return matchPart(fields.minute, parts.minute, 0) && matchPart(fields.hour, parts.hour, 0) && matchPart(fields.month, parts.month, 1);
}

// ---------------------------------------------------------------------------
// Timezone-aware wall-clock iteration
// ---------------------------------------------------------------------------

function tzFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false,
    weekday: 'short',
  });
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

interface WallClock {
  year: number; month: number; day: number;
  hour: number; minute: number;
  dow: number;
  /** ms between the wall-clock interpretation and the true UTC instant. */
  offsetMs: number;
}

function wallClock(at: Date, fmt: Intl.DateTimeFormat): WallClock {
  const parts = fmt.formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0; // some ICU builds render midnight as 24
  const minute = Number(get('minute'));
  const dow = Math.max(0, WEEKDAYS.indexOf(get('weekday') as (typeof WEEKDAYS)[number]));
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, get('second') ? Number(get('second')) : 0);
  return { year, month, day, hour, minute, dow, offsetMs: asUtc - Math.floor(at.getTime() / 1000) * 1000 };
}

/** ISO 8601 string with the timezone's offset (or "Z" for UTC). */
function isoWithOffset(at: Date, offsetMs: number): string {
  const wall = new Date(at.getTime() + offsetMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const base = `${wall.getUTCFullYear()}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}T${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}:${pad(wall.getUTCSeconds())}`;
  if (offsetMs === 0) return `${base}Z`;
  const sign = offsetMs > 0 ? '+' : '-';
  const abs = Math.abs(offsetMs);
  return `${base}${sign}${pad(Math.floor(abs / 3600000))}:${pad(Math.round((abs % 3600000) / 60000))}`;
}

export interface NextRunsResult {
  ok: true;
  runs: string[]; // ISO 8601 with the timezone's offset
}

export interface NextRunsError {
  ok: false;
  error: string;
}

/** Wall-clock timestamp in minutes since the Unix epoch (the wall time read as if it were UTC). */
function wallAbsMinutes(wall: WallClock): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute) / 60000;
}

/** Does the expression match this absolute wall minute, with its own date? */
function cronMatchesWallMinute(fields: CronFields, absMin: number): boolean {
  const d = new Date(absMin * 60000);
  return cronMatches(fields, {
    minute: d.getUTCMinutes(),
    hour: d.getUTCHours(),
    dom: d.getUTCDate(),
    month: d.getUTCMonth() + 1,
    dow: d.getUTCDay(),
  });
}

/**
 * First real instant in (lo, hi] whose wall clock is at or after `target`
 * (wall minutes since epoch). Precondition: lo renders before `target` and hi
 * renders at or after it; used to locate the end of a spring-forward gap.
 */
function firstInstantAtOrAfterWall(lo: number, hi: number, target: number, fmt: Intl.DateTimeFormat): number {
  while (hi - lo > 60000) {
    const mid = lo + Math.floor((hi - lo) / (2 * 60000)) * 60000;
    if (wallAbsMinutes(wallClock(new Date(mid), fmt)) >= target) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * Next `count` (default 5) times the expression fires, on or after `from`
 * (default now), interpreted in `tz` (default UTC). Bounded search: gives up
 * after five years without a full schedule.
 *
 * DST semantics: a run scheduled inside a spring-forward gap (a wall clock
 * time that does not exist, e.g. 02:30 on the night Berlin loses an hour)
 * fires once, at the end of the gap — the first real instant at or after the
 * scheduled wall time — the way Vixie cron runs the job when it catches up
 * after the transition. During the fall-back repeated hour a wall time occurs
 * twice and the schedule fires twice, also as Vixie cron does.
 */
export function nextRuns(
  expr: string,
  opts: { count?: number; tz?: string; from?: Date } = {},
): NextRunsResult | NextRunsError {
  const parsed = parseCronExpression(expr);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const count = opts.count ?? 5;
  if (!Number.isInteger(count) || count < 1 || count > 100) return { ok: false, error: 'count must be 1-100.' };
  const tz = opts.tz ?? 'UTC';
  if (!isValidTimeZone(tz)) return { ok: false, error: `Unknown timezone "${tz}".` };

  const fields = parsed.fields;
  const fmt = tzFormatter(tz);
  const from = opts.from ?? new Date();
  // Start at the next whole minute after `from`.
  let cursor = new Date(Math.floor(from.getTime() / 60000) * 60000 + 60000);
  const end = cursor.getTime() + 5 * 366 * 24 * 3600 * 1000;

  const runs: string[] = [];
  // Wall clock of the previously visited instant, for spring-forward detection.
  let prevAt = 0;
  let prevWall: WallClock | null = null;
  while (cursor.getTime() < end && runs.length < count) {
    const wall = wallClock(cursor, fmt);

    // Spring-forward gap: real time advanced N minutes but the wall clock
    // jumped further, so the wall minutes immediately before the new wall
    // time never existed (e.g. 02:00-02:59 on the night Berlin loses an
    // hour). A schedule matching any of them fires once, at the end of the
    // gap — the first real instant at or after the scheduled wall time —
    // like Vixie cron running the job when it catches up after the
    // transition. Fall-back repeats need no special handling: the walk
    // visits both real instants, and each renders the same wall time.
    if (prevWall) {
      const realDelta = (cursor.getTime() - prevAt) / 60000;
      const wallDelta = wallAbsMinutes(wall) - wallAbsMinutes(prevWall);
      if (wallDelta > realDelta && wallDelta - realDelta <= 1440) {
        const gapSize = wallDelta - realDelta;
        const gapEnd = wallAbsMinutes(wall);
        let matched = -1;
        for (let m = gapEnd - gapSize; m < gapEnd; m++) {
          if (cronMatchesWallMinute(fields, m)) {
            matched = m;
            break;
          }
        }
        if (matched >= 0) {
          const at = firstInstantAtOrAfterWall(prevAt, cursor.getTime(), matched, fmt);
          const atWall = wallClock(new Date(at), fmt);
          runs.push(isoWithOffset(new Date(at), atWall.offsetMs));
          if (runs.length >= count) break;
          // Re-evaluate the gap-end minute itself: it may match too.
          prevAt = at;
          prevWall = atWall;
          cursor = new Date(at);
          continue;
        }
      }
    }

    if (!cronMatches(fields, { minute: wall.minute, hour: wall.hour, dom: wall.day, month: wall.month, dow: wall.dow })) {
      // Coarse skipping: if the wall hour cannot match, jump to the next
      // wall hour; if the wall day cannot match, jump to the next wall day.
      if (!matchPart(fields.hour, wall.hour, 0)) {
        prevAt = cursor.getTime();
        prevWall = wall;
        cursor = new Date(cursor.getTime() + (60 - wall.minute) * 60000);
        continue;
      }
      const dayOk =
        cronMatches({ ...fields, minute: '*', hour: '*' }, { minute: 0, hour: 0, dom: wall.day, month: wall.month, dow: wall.dow });
      if (!dayOk) {
        prevAt = cursor.getTime();
        prevWall = wall;
        cursor = new Date(cursor.getTime() + (24 - wall.hour) * 3600000 - wall.minute * 60000);
        continue;
      }
      prevAt = cursor.getTime();
      prevWall = wall;
      cursor = new Date(cursor.getTime() + 60000);
      continue;
    }
    runs.push(isoWithOffset(cursor, wall.offsetMs));
    prevAt = cursor.getTime();
    prevWall = wall;
    cursor = new Date(cursor.getTime() + 60000);
  }
  if (runs.length === 0) return { ok: false, error: 'This schedule never fires within the next five years.' };
  return { ok: true, runs };
}
