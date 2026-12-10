import type { Data, Entry, Part, Period, WorkloadPeriod } from '../shared/types';

// ---------- Dates (ISO strings, computed in UTC so DST never shifts a day) ----------

const DAY_MS = 86_400_000;

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toISO = (d: Date) => d.toISOString().slice(0, 10);

export function todayISO(now = new Date()): string {
  return toISO(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

export function addDays(iso: string, n: number): string {
  return toISO(new Date(toDate(iso).getTime() + n * DAY_MS));
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(iso: string): number {
  return toDate(iso).getUTCDay() || 7;
}

export function mondayOf(iso: string): string {
  return addDays(iso, 1 - isoWeekday(iso));
}

export function isoWeekNumber(iso: string): number {
  const thursday = toDate(addDays(iso, 4 - isoWeekday(iso)));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - yearStart) / DAY_MS / 7) + 1;
}

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

// ---------- Durations ----------

/**
 * Parses "7.5", "7,5", "7.15", "7:30", "7h30", "7h 30min", "45m" or "-1:30" into minutes.
 * Two digits after "." or "," are minutes like after ":" ("7.15" = 7 h 15 min); one digit is
 * a decimal hour ("7.5" = 7 h 30 min). Returns null for anything it does not understand;
 * "" also returns null.
 */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, '');
  if (s === '') return null;
  const sign = s.startsWith('-') ? -1 : 1;
  const body = s.replace(/^[+-]/, '');

  let m: RegExpMatchArray | null;
  if ((m = body.match(/^(\d+)(?:[.,](\d))?h?$/))) {
    return sign * (Number(m[1]) * 60 + Number(m[2] ?? 0) * 6);
  }
  if ((m = body.match(/^(\d+)(?::(\d{1,2})|[.,](\d{2}))$/)) && Number(m[2] ?? m[3]) < 60) {
    return sign * (Number(m[1]) * 60 + Number(m[2] ?? m[3]));
  }
  if ((m = body.match(/^(\d+)h(\d{1,2})(?:m|min)?$/)) && Number(m[2]) < 60) {
    return sign * (Number(m[1]) * 60 + Number(m[2]));
  }
  if ((m = body.match(/^(\d+)(?:m|min)$/))) {
    return sign * Number(m[1]);
  }
  return null;
}

/** 435 -> "7:15", -90 -> "-1:30". Rounds to whole minutes. */
export function formatHM(minutes: number): string {
  const r = Math.round(minutes);
  const abs = Math.abs(r);
  return `${r < 0 ? '-' : ''}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
}

/** 65 -> "1 h 05 min"; with signed: "+1 h 05 min" / "−1 h 05 min". */
export function formatDuration(minutes: number, signed = false): string {
  const r = Math.round(minutes);
  const abs = Math.abs(r);
  const text = `${Math.floor(abs / 60)} h ${String(abs % 60).padStart(2, '0')} min`;
  if (!signed || r === 0) return r < 0 ? `−${text}` : text;
  return `${r > 0 ? '+' : '−'}${text}`;
}

/** 1 -> "1 day", 3 -> "3 days". */
export function formatDays(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

const clockMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Minutes from start to end; an end before the start means past midnight. Unfinished = 0. */
function spanMinutes({ start, end }: Period): number {
  if (!start || !end) return 0;
  const span = clockMinutes(end) - clockMinutes(start);
  return span < 0 ? span + 24 * 60 : span;
}

/** Minutes of one later time input. Unfinished = 0. */
const partMinutes = (p: Part): number => (p.mode === 'total' ? (p.minutes ?? 0) : spanMinutes(p));

const partsMinutes = (parts: Part[]) => parts.reduce((sum, p) => sum + partMinutes(p), 0);

/**
 * Worked minutes for a start/end range plus any later time inputs, less the break;
 * an end before the start means past midnight.
 */
export function rangeMinutes(start: string, end: string, breakMin: number, extra: Part[] = []): number {
  return Math.max(0, spanMinutes({ start, end }) + partsMinutes(extra) - breakMin);
}

// ---------- Targets and balances ----------

export function dayWorked(entry: Entry | undefined): number {
  if (!entry) return 0;
  switch (entry.mode) {
    case 'total':
      return (entry.minutes ?? 0) + partsMinutes(entry.extra ?? []);
    case 'range':
      return rangeMinutes(entry.start, entry.end, entry.breakMin, entry.extra);
    case 'off':
    case 'vacation':
      return 0;
  }
}

/** Workload % in force on `date`: the latest period starting on or before it (100% if none). */
export function percentOn(date: string, periods: WorkloadPeriod[]): number {
  let best: WorkloadPeriod | undefined;
  for (const p of periods) {
    if (p.from <= date && (!best || p.from > best.from)) best = p;
  }
  return best ? best.percent : 100;
}

export function dayTarget(date: string, data: Data): number {
  const { workdays, fullTimeWeekMinutes } = data.settings;
  if (!workdays.includes(isoWeekday(date))) return 0;
  const mode = data.entries[date]?.mode;
  if (mode === 'off' || mode === 'vacation') return 0;
  return (fullTimeWeekMinutes / workdays.length) * (percentOn(date, data.workloadPeriods) / 100);
}

export interface DaySummary {
  date: string;
  worked: number;
  target: number;
  vacation: boolean;
}

export interface WeekSummary {
  monday: string;
  days: DaySummary[];
  worked: number;
  target: number;
  diff: number;
  /** Number of days marked as vacation. */
  vacationDays: number;
}

const daySummary = (date: string, data: Data): DaySummary => ({
  date,
  worked: dayWorked(data.entries[date]),
  target: dayTarget(date, data),
  vacation: data.entries[date]?.mode === 'vacation',
});

function summarize(monday: string, days: DaySummary[]): WeekSummary {
  const worked = days.reduce((a, d) => a + d.worked, 0);
  const target = days.reduce((a, d) => a + d.target, 0);
  const vacationDays = days.filter((d) => d.vacation).length;
  return { monday, days, worked, target, diff: worked - target, vacationDays };
}

/** Full Monday–Sunday summary, regardless of tracking start or today. */
export function weekSummary(monday: string, data: Data): WeekSummary {
  return summarize(
    monday,
    weekDays(monday).map((date) => daySummary(date, data)),
  );
}

export interface HistoryRow extends WeekSummary {
  /** Running balance at the end of this week (includes the opening balance). */
  balance: number;
}

export interface History {
  rows: HistoryRow[];
  /** Running balance at the end of today. */
  balance: number;
  /** Vacation days used from the tracking start up to and including today. */
  vacationDays: number;
  /** Vacation days entered before the tracking start (outside the tracked weeks). */
  vacationDaysBefore: number;
}

/**
 * Week-by-week totals from the tracking start up to and including `today`.
 * Days after today are left out, so an unfinished week never shows as missing hours.
 */
export function history(data: Data, today: string): History {
  const start = data.settings.trackingStart;
  let balance = data.settings.openingBalanceMinutes;
  let vacationDays = 0;
  const rows: HistoryRow[] = [];
  const vacationDaysBefore = Object.entries(data.entries).filter(
    ([date, e]) => e.mode === 'vacation' && date < start,
  ).length;
  if (start > today) return { rows, balance, vacationDays, vacationDaysBefore };

  for (let monday = mondayOf(start); monday <= today; monday = addDays(monday, 7)) {
    const days = weekDays(monday)
      .filter((date) => date >= start && date <= today)
      .map((date) => daySummary(date, data));
    const week = summarize(monday, days);
    balance += week.diff;
    vacationDays += week.vacationDays;
    rows.push({ ...week, balance });
  }
  return { rows, balance, vacationDays, vacationDaysBefore };
}

/** Vacation days entered after `today` (from the tracking start on). */
export function plannedVacationDays(data: Data, today: string): number {
  const from = data.settings.trackingStart > today ? data.settings.trackingStart : addDays(today, 1);
  return Object.entries(data.entries).filter(([date, e]) => e.mode === 'vacation' && date >= from).length;
}
