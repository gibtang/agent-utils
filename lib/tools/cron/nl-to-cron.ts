/**
 * Deterministic natural-language → cron translator for the cron-builder
 * microtool (#35). Phrase rules only — no LLM in the loop — so every output is
 * reproducible and testable. The parsed expression is always shown back to the
 * user next to a plain-English readback, so a misparse is visible before the
 * schedule is copied anywhere.
 *
 * Grammar understood (English, case-insensitive):
 *   frequency   every minute/hour/day, every N minutes/hours, hourly, daily
 *   time        at 9am, at 9:30am, at 17:00, noon, midnight, :30 / half hour
 *   window      every 10 minutes from 9am to 5pm (between X and Y also works)
 *   days        every weekday, weekdays, weekends, monday…sunday (lists via "and")
 *   day/month   on the 15th, 1st of every month, first day of month,
 *               every january 1st, in january
 *   timezone    … in America/New_York / ET / PT / CT / MT / UTC / GMT
 */

import { isValidTimeZone } from './cron';

export interface NaturalCronResult {
  ok: true;
  /** 5-field cron expression (minute hour dom month dow). */
  expr: string;
  /** IANA timezone the phrase requested, or null when none given. */
  tz: string | null;
  explanation: string;
  warnings: string[];
}

export interface NaturalCronError {
  ok: false;
  error: string;
}

const TZ_ALIASES: Record<string, string> = {
  et: 'America/New_York', est: 'America/New_York', edt: 'America/New_York',
  ct: 'America/Chicago', cst: 'America/Chicago', cdt: 'America/Chicago',
  mt: 'America/Denver', mst: 'America/Denver', mdt: 'America/Denver',
  pt: 'America/Los_Angeles', pst: 'America/Los_Angeles', pdt: 'America/Los_Angeles',
  utc: 'UTC', gmt: 'UTC',
};

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const WEEKDAY_NUMBERS: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3, thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

interface Schedule {
  minute: string;
  hour: string;
  dom: string;
  month: string;
  dow: string;
}

interface ParsedTime { hour: number | null; minute: number }

function parseClock(hRaw: string, mRaw: string | undefined, meridiem: string | undefined): ParsedTime | null {
  let hour = Number(hRaw);
  const minute = mRaw === undefined ? 0 : Number(mRaw);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 || minute > 59) return null;
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  if (meridiem && hour > 23) return null;
  return { hour, minute };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Extract and remove the timezone phrase. Returns the remaining text and tz. */
function extractTimezone(text: string): { text: string; tz: string | null; error: string | null } {
  // "in America/New_York" / "in UTC" — explicit marker.
  const explicit = text.match(/\bin\s+([a-z0-9_+\-/]+)\s*$/);
  // Bare abbreviation suffix: "…at 9am ET".
  const bare = text.match(/\b(et|est|edt|ct|cst|cdt|mt|mst|mdt|pt|pst|pdt|utc|gmt)\s*$/);
  const match = explicit ?? bare;
  if (!match) return { text, tz: null, error: null };
  const candidate = match[1];
  // "every day at 9am in December" — "in <month>" is a month phrase, not a
  // timezone; leave the text for extractMonth instead of erroring.
  if (explicit && MONTHS.includes(candidate)) return { text, tz: null, error: null };
  const rest = text.slice(0, match.index).trim().replace(/,$/, '');
  const mapped = TZ_ALIASES[candidate];
  if (mapped) return { text: rest, tz: mapped, error: null };
  if (isValidTimeZone(candidate)) {
    // Canonicalize casing via ICU ("america/new_york" → "America/New_York").
    const canonical = new Intl.DateTimeFormat('en-US', { timeZone: candidate }).resolvedOptions().timeZone;
    return { text: rest, tz: canonical, error: null };
  }
  return { text, tz: null, error: `"${candidate}" is not a timezone we recognize. Try "in America/New_York", "in ET", or "in UTC".` };
}

function extractTime(text: string): { text: string; time: ParsedTime | null } {
  // Normalize "on the half hour" / "on the hour" into the ":NN" minute form.
  text = text.replace(/\bon the half hour\b/g, 'at :30').replace(/\bon the hour\b/g, 'at :00');
  const atMinute = text.match(/\bat\s*:(\d{2})\b/);
  if (atMinute) {
    const minute = Number(atMinute[1]);
    if (minute > 59) return { text, time: null };
    return { text: text.replace(atMinute[0], '').trim(), time: { hour: null, minute } };
  }
  const noon = text.match(/\b(noon|midnight)\b/);
  if (noon) {
    const rest = text.replace(noon[0], '').trim();
    return { text: rest, time: noon[1] === 'noon' ? { hour: 12, minute: 0 } : { hour: 0, minute: 0 } };
  }
  const atTime = text.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (atTime) {
    const time = parseClock(atTime[1], atTime[2], atTime[3]);
    if (!time) return { text, time: null };
    return { text: text.replace(atTime[0], '').trim(), time };
  }
  // Bare "9am" without "at" ("every weekday 9am").
  const bare = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (bare) {
    const time = parseClock(bare[1], bare[2], bare[3]);
    if (!time) return { text, time: null };
    return { text: text.replace(bare[0], '').trim(), time };
  }
  return { text, time: null };
}

/** "every 10 minutes from 9am to 5pm" → { step, field, window } */
function extractIntervalAndWindow(text: string): {
  text: string;
  step: number | null;
  unit: 'minute' | 'hour' | null;
  window: { start: ParsedTime; end: ParsedTime } | null;
  error: string | null;
} {
  if (/\bseconds?\b/.test(text)) {
    return { text, step: null, unit: null, window: null, error: "Cron's smallest unit is one minute — rephrase the schedule in minutes." };
  }
  const windowMatch = text.match(
    /(?:\bfrom\b|\bbetween\b)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s+(?:and|to|until|through)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/,
  );
  let window: { start: ParsedTime; end: ParsedTime } | null = null;
  let rest = text;
  if (windowMatch) {
    const start = parseClock(windowMatch[1], windowMatch[2], windowMatch[3]);
    const end = parseClock(windowMatch[4], windowMatch[5], windowMatch[6]);
    if (!start || !end || start.hour === null || end.hour === null) {
      return { text, step: null, unit: null, window: null, error: 'Could not parse that time range. Use 24-hour times or am/pm, e.g. "from 9am to 5pm".' };
    }
    if (end.hour * 60 + end.minute <= start.hour * 60 + start.minute) {
      return { text, step: null, unit: null, window: null, error: 'The end of the time range must be after the start.' };
    }
    window = { start, end };
    rest = text.replace(windowMatch[0], '').trim();
  }

  const intervalMatch = rest.match(/\bevery\s+(\d{1,3})\s+(minutes?|mins?|hours?|hrs?)\b/);
  if (intervalMatch) {
    const step = Number(intervalMatch[1]);
    const unit = /^m/.test(intervalMatch[2]) ? 'minute' : 'hour';
    const max = unit === 'minute' ? 59 : 23;
    if (step < 1 || step > max) {
      return { text, step: null, unit: null, window, error: `"every ${step} ${unit}s" is out of range (1-${max}).` };
    }
    return { text: rest.replace(intervalMatch[0], '').trim(), step, unit, window, error: null };
  }
  if (window) {
    return { text: rest, step: null, unit: null, window: null, error: 'A time range needs a frequency, e.g. "every 15 minutes from 9am to 5pm".' };
  }
  return { text: rest, step: null, unit: null, window: null, error: null };
}

function extractDayOfMonth(text: string): { text: string; dom: number | null } {
  const first = text.match(/\bfirst day of (?:the )?month\b/);
  if (first) return { text: text.replace(first[0], '').trim(), dom: 1 };
  const nth = text.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/);
  if (nth) {
    const day = Number(nth[1]);
    if (day >= 1 && day <= 31) return { text: text.replace(nth[0], '').trim(), dom: day };
    return { text: text.replace(nth[0], '').trim(), dom: null };
  }
  return { text, dom: null };
}

function extractMonth(text: string): { text: string; month: number | null } {
  for (let i = 0; i < MONTHS.length; i++) {
    const match = text.match(new RegExp(`\\b${MONTHS[i]}\\b`));
    if (match) return { text: text.replace(match[0], '').trim(), month: i + 1 };
  }
  return { text, month: null };
}

function extractWeekdays(text: string): { text: string; dows: number[] | null; error: string | null } {
  let rest = text.replace(
    /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s\b/g,
    '$1',
  );
  const dows = new Set<number>();

  if (/\bweekdays?\b/.test(rest) || /\bbusiness days?\b/.test(rest)) {
    for (let d = 1; d <= 5; d++) dows.add(d);
    rest = rest.replace(/\bweekdays?\b/g, '').replace(/\bbusiness days?\b/g, '').trim();
  }
  if (/\bweekends?\b/.test(rest)) {
    dows.add(6);
    dows.add(0);
    rest = rest.replace(/\bweekends?\b/g, '').trim();
  }

  const weekdayPattern = /\b(sun|mon|tues?|wed|thur?s?|fri|sat|sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:s|day)?\b/g;
  for (const match of rest.matchAll(weekdayPattern)) {
    const key = match[1];
    const value = WEEKDAY_NUMBERS[key];
    if (value !== undefined) {
      dows.add(value);
      rest = rest.replace(match[0], ' ').trim();
    }
  }
  return { text: rest, dows: dows.size > 0 ? [...dows].sort((a, b) => a - b) : null, error: null };
}

/** Words the parser intentionally ignores as filler. */
const STOPWORDS = new Set(['every', 'each', 'at', 'on', 'in', 'the', 'a', 'an', 'of', 'and', 'to', 'monthly', 'weekly', 'daily', 'hourly', 'minutely', 'everyday', 'day', 'days', 'month', 'months', 'minute', 'minutes', 'min', 'hour', 'hours', 'hr', 'hrs', 'runs', 'run', 'job']);

/** Any leftover content word means part of the phrase was not understood. */
function leftoverWords(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .filter((w) => w.length > 0 && !STOPWORDS.has(w));
}

function dowList(dows: number[]): string {
  // Compress consecutive days into ranges: [1,2,3,4,5] → "1-5".
  const parts: string[] = [];
  let start = dows[0];
  let end = dows[0];
  for (const d of dows.slice(1).concat(Number.NaN)) {
    if (d === end + 1) {
      end = d;
      continue;
    }
    parts.push(start === end ? String(start) : `${start}-${end}`);
    start = d;
    end = d;
  }
  return parts.join(',');
}

function buildSchedule(text: string, time: ParsedTime | null, step: number | null, unit: 'minute' | 'hour' | null, window: { start: ParsedTime; end: ParsedTime } | null, dom: number | null, month: number | null, dows: number[] | null): Schedule | null {
  const schedule: Schedule = { minute: '0', hour: '0', dom: '*', month: '*', dow: '*' };

  if (dom !== null) schedule.dom = String(dom);
  if (month !== null) schedule.month = String(month);
  if (dows) schedule.dow = dowList(dows);

  if (step !== null && unit === 'minute') {
    schedule.minute = `*/${step}`;
    if (window) {
      schedule.hour = `${window.start.hour}-${window.end.hour}`;
    } else {
      schedule.hour = time ? String(time.hour) : '*';
    }
    return schedule;
  }
  if (step !== null && unit === 'hour') {
    schedule.minute = window ? String(window.start.minute) : time ? String(time.minute) : '0';
    // Anchor hour steps at the window's start hour: "every 3 hours from 9am
    // to 5pm" fires at 9, 12, 15 — not every hour in the range. A plain
    // range would drop the step entirely.
    schedule.hour = window ? `${window.start.hour}-${window.end.hour}/${step}` : `*/${step}`;
    return schedule;
  }
  if (time) {
    schedule.minute = String(time.minute);
    if (time.hour !== null) {
      schedule.hour = String(time.hour);
      return schedule;
    }
    schedule.hour = '*'; // "at :30" — minute past every hour
    return schedule;
  }
  // "every hour" / "hourly": fires on the hour, every hour.
  if (/\b(every hour|hourly|each hour)\b/.test(text)) {
    schedule.hour = '*';
    return schedule;
  }
  // "every minute": minute field wildcard.
  if (/\b(every minute|each minute|minutely)\b/.test(text)) {
    schedule.minute = '*';
    schedule.hour = '*';
    return schedule;
  }
  // "every hour at :30" / "on the half hour": minute past every hour.
  if (/\b(half hour|:30)\b/.test(text)) {
    schedule.minute = '30';
    schedule.hour = '*';
    return schedule;
  }
  // A day/month/dow-only phrase with no time defaults to midnight.
  if (dom !== null || month !== null || dows || /\b(every day|daily|everyday|each day)\b/.test(text)) {
    return schedule;
  }
  return null;
}

function buildExplanation(schedule: Schedule, tz: string | null, domDowWarning: string | null): string {
  const pieces: string[] = [];
  const hourStepMatch = schedule.hour.match(/^(\d+)-(\d+)\/(\d+)$/);
  if (schedule.minute.startsWith('*/')) pieces.push(`every ${schedule.minute.slice(2)} minutes`);
  else if (schedule.hour.startsWith('*/')) pieces.push(`every ${schedule.hour.slice(2)} hours`);
  else if (hourStepMatch) pieces.push(`every ${hourStepMatch[3]} hours`);
  else if (schedule.minute === '*' && schedule.hour === '*') pieces.push('every minute');
  else if (schedule.hour === '*') pieces.push(`at minute ${schedule.minute} past every hour`);
  else pieces.push(`at ${pad2(Number(schedule.hour))}:${pad2(Number(schedule.minute))}`);

  if (schedule.hour.includes('-') && schedule.hour !== '*') pieces.push(`between hours ${schedule.hour.replace(/\/\d+$/, '').replace('-', ' and ')} (24h)`);
  if (schedule.dow !== '*') {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    if (schedule.dow === '1-5') pieces.push('on weekdays (Mon–Fri)');
    else if (schedule.dow === '0,6' || schedule.dow === '6,0') pieces.push('on weekends');
    else pieces.push(`on ${schedule.dow.split(',').map((d) => names[Number(d)]).join(', ')}`);
  }
  if (schedule.dom !== '*') pieces.push(`on day ${schedule.dom} of the month`);
  if (schedule.month !== '*') pieces.push(`in ${MONTHS[Number(schedule.month) - 1]}`);
  pieces.push(tz ? `times in ${tz}` : 'times in the schedule’s timezone (UTC unless you set one)');

  let explanation = `Runs ${pieces.join(', ')}.`;
  if (domDowWarning) explanation += ` Note: ${domDowWarning}`;
  return explanation;
}

export function parseNaturalCron(input: string): NaturalCronResult | NaturalCronError {
  const cleaned = input.toLowerCase().replace(/[.!]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return { ok: false, error: 'Type a schedule in plain English, e.g. "every weekday at 9am ET".' };
  if (/seconds?/.test(cleaned)) {
    return { ok: false, error: "Cron's smallest unit is one minute — rephrase the schedule in minutes." };
  }

  const tzResult = extractTimezone(cleaned);
  if (tzResult.error) return { ok: false, error: tzResult.error };
  let rest = tzResult.text;

  const intervalResult = extractIntervalAndWindow(rest);
  if (intervalResult.error) return { ok: false, error: intervalResult.error };
  rest = intervalResult.text;

  const timeResult = extractTime(rest);
  rest = timeResult.text;

  const domResult = extractDayOfMonth(rest);
  rest = domResult.text;

  const monthResult = extractMonth(rest);
  rest = monthResult.text;

  const dowResult = extractWeekdays(rest);
  rest = dowResult.text;

  const leftovers = leftoverWords(rest);
  if (leftovers.length > 0) {
    return {
      ok: false,
      error: `Don't understand "${leftovers.join(' ')}" in that phrase. Try concrete pieces like "every weekday at 9am ET", "every 15 minutes", or "on the 1st of every month at noon".`,
    };
  }

  const domDowWarning =
    domResult.dom !== null && dowResult.dows
      ? 'both a day-of-month and weekdays were given; standard cron fires when EITHER matches.'
      : null;

  const schedule = buildSchedule(
    rest,
    timeResult.time,
    intervalResult.step,
    intervalResult.unit,
    intervalResult.window,
    domResult.dom,
    monthResult.month,
    dowResult.dows,
  );
  if (!schedule) {
    return {
      ok: false,
      error: 'Could not map that to a schedule. Try "every day at 9am", "every 15 minutes", "every weekday at 9am ET", or "on the 1st of every month at noon".',
    };
  }

  const expr = `${schedule.minute} ${schedule.hour} ${schedule.dom} ${schedule.month} ${schedule.dow}`;
  return {
    ok: true,
    expr,
    tz: tzResult.tz,
    explanation: buildExplanation(schedule, tzResult.tz, domDowWarning),
    warnings: domDowWarning ? [domDowWarning] : [],
  };
}
