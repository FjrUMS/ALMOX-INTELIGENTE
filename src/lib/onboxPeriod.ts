import { OnboxRequest, toDateObject } from '../types/almox';

const DAY_NAMES_PT = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;

export interface OnboxPeriodInfo {
  periodKey: string; // YYYY-MM-DD_YYYY-MM-DD
  periodStart: string; // YYYY-MM-DD (always Tuesday)
  periodEnd: string; // YYYY-MM-DD (always following Monday)
  periodLabel: string; // "Período de terça-feira, 15/12/2026, até segunda-feira, 21/12/2026."
  periodShortLabel: string; // "15/12/2026 a 21/12/2026"
  sheetName: string; // Excel sheet name safe (<= 31 chars): "15-12-2026 a 21-12-2026"
  deferredAfterCutoff: boolean; // True when submitted on Monday after 12:00
}

export interface OnboxDayGroup {
  dayKey: string; // YYYY-MM-DD
  dayLabel: string; // "Terça-feira, 15/12/2026"
  items: OnboxRequest[];
}

export interface OnboxPeriodGroup {
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  periodShortLabel: string;
  sheetName: string;
  isCurrent: boolean;
  isClosed: boolean;
  totalItems: number;
  days: OnboxDayGroup[];
  items: OnboxRequest[];
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDay(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function formatBrDate(d: Date): string {
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatBrDateDash(d: Date): string {
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
}

export function parseIsoDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function capitalizeFirst(text: string): string {
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatDayHeading(d: Date): string {
  const dayName = DAY_NAMES_PT[d.getDay()];
  return `${capitalizeFirst(dayName)}, ${formatBrDate(d)}`;
}

const SAO_PAULO_TZ = 'America/Sao_Paulo';

interface TzParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const tzFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: SAO_PAULO_TZ,
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function getSaoPauloParts(date: Date): TzParts {
  const parts = tzFormatter.formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const rawHour = pick('hour');
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: pick('minute'),
    second: pick('second'),
  };
}

function calendarDateFromParts(parts: { year: number; month: number; day: number }): Date {
  return new Date(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0);
}

/**
 * Computes the UTC instant for a given wall-clock date/time in America/Sao_Paulo.
 */
function saoPauloWallTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0
): number {
  const approxUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const sp = getSaoPauloParts(new Date(approxUtc));
  const spAsUtc = Date.UTC(sp.year, sp.month - 1, sp.day, sp.hour, sp.minute, sp.second);
  const offsetMs = spAsUtc - approxUtc;
  return approxUtc - offsetMs;
}

/**
 * Computes the Tuesday-to-Monday ONBOX purchasing period for a given timestamp.
 * Rule (America/Sao_Paulo):
 * - Sent every Monday to Suprimentos.
 * - Any item added on Monday AFTER 12:00:00 (Brasília) automatically goes to the NEXT week's period
 *   (starting the immediately following Tuesday and ending the Monday after that).
 */
export function computeOnboxPeriod(dateInput: Date = new Date()): OnboxPeriodInfo {
  const sp = getSaoPauloParts(dateInput);
  const localCalendar = calendarDateFromParts(sp);
  const dow = localCalendar.getDay(); // 0=Sun, 1=Mon, 2=Tue, ..., 6=Sat
  const isMondayAfterNoon =
    dow === 1 &&
    (sp.hour > 12 ||
      (sp.hour === 12 && (sp.minute > 0 || sp.second > 0)));

  const start = new Date(localCalendar.getTime());
  if (isMondayAfterNoon) {
    start.setDate(start.getDate() + 1); // Next day is Tuesday
  } else {
    // Days elapsed since the period's Tuesday
    const offset = (dow + 5) % 7;
    start.setDate(start.getDate() - offset);
  }

  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 0, 0, 0, 0);

  const periodStart = toIsoDay(start);
  const periodEnd = toIsoDay(end);
  const periodKey = `${periodStart}_${periodEnd}`;
  const startBr = formatBrDate(start);
  const endBr = formatBrDate(end);
  const periodLabel = `Período de terça-feira, ${startBr}, até segunda-feira, ${endBr}.`;
  const periodShortLabel = `${startBr} a ${endBr}`;
  const sheetName = `${formatBrDateDash(start)} a ${formatBrDateDash(end)}`.slice(0, 31);

  return {
    periodKey,
    periodStart,
    periodEnd,
    periodLabel,
    periodShortLabel,
    sheetName,
    deferredAfterCutoff: isMondayAfterNoon,
  };
}

export function buildPeriodInfoFromDates(periodStart: string, periodEnd: string): OnboxPeriodInfo {
  const start = parseIsoDay(periodStart);
  const end = parseIsoDay(periodEnd);
  const startBr = formatBrDate(start);
  const endBr = formatBrDate(end);
  return {
    periodKey: `${periodStart}_${periodEnd}`,
    periodStart,
    periodEnd,
    periodLabel: `Período de terça-feira, ${startBr}, até segunda-feira, ${endBr}.`,
    periodShortLabel: `${startBr} a ${endBr}`,
    sheetName: `${formatBrDateDash(start)} a ${formatBrDateDash(end)}`.slice(0, 31),
    deferredAfterCutoff: false,
  };
}

/**
 * Returns true if the given period has already passed its Monday 12:00 (America/Sao_Paulo) cutoff.
 */
export function isPeriodClosed(periodEnd: string, now: Date = new Date()): boolean {
  const [y, m, d] = periodEnd.split('-').map(Number);
  const cutoffUtcMs = saoPauloWallTimeToUtcMs(y || 1970, m || 1, d || 1, 12, 0, 0);
  return now.getTime() > cutoffUtcMs;
}

/**
 * Groups ONBOX requests by their Tuesday→Monday period (newest first),
 * and inside each period groups items by submission day (chronological Tuesday→Monday).
 */
export function groupOnboxByPeriodAndDay(
  items: OnboxRequest[],
  now: Date = new Date()
): OnboxPeriodGroup[] {
  const currentInfo = computeOnboxPeriod(now);
  const periodMap = new Map<string, OnboxPeriodGroup>();

  // Always include the active current period so the user sees it immediately
  periodMap.set(currentInfo.periodKey, {
    periodKey: currentInfo.periodKey,
    periodStart: currentInfo.periodStart,
    periodEnd: currentInfo.periodEnd,
    periodLabel: currentInfo.periodLabel,
    periodShortLabel: currentInfo.periodShortLabel,
    sheetName: currentInfo.sheetName,
    isCurrent: true,
    isClosed: false,
    totalItems: 0,
    days: [],
    items: [],
  });

  for (const item of items) {
    const created = toDateObject(item.createdAt) || now;
    const info =
      item.periodKey && item.periodStart && item.periodEnd
        ? buildPeriodInfoFromDates(item.periodStart, item.periodEnd)
        : computeOnboxPeriod(created);

    let group = periodMap.get(info.periodKey);
    if (!group) {
      const closed = isPeriodClosed(info.periodEnd, now);
      group = {
        periodKey: info.periodKey,
        periodStart: info.periodStart,
        periodEnd: info.periodEnd,
        periodLabel: info.periodLabel,
        periodShortLabel: info.periodShortLabel,
        sheetName: info.sheetName,
        isCurrent: info.periodKey === currentInfo.periodKey,
        isClosed: info.periodKey !== currentInfo.periodKey && closed,
        totalItems: 0,
        days: [],
        items: [],
      };
      periodMap.set(info.periodKey, group);
    }

    group.items.push(item);
    group.totalItems += 1;
  }

  // Group items within each period by day
  for (const group of periodMap.values()) {
    const dayMap = new Map<string, OnboxDayGroup>();

    for (const item of group.items) {
      const created = toDateObject(item.createdAt) || now;
      const spCalendar = calendarDateFromParts(getSaoPauloParts(created));
      const dayKey = toIsoDay(spCalendar);
      let dayGroup = dayMap.get(dayKey);
      if (!dayGroup) {
        dayGroup = {
          dayKey,
          dayLabel: formatDayHeading(spCalendar),
          items: [],
        };
        dayMap.set(dayKey, dayGroup);
      }
      dayGroup.items.push(item);
    }

    // Sort days chronologically (oldest first inside a week)
    const sortedDays = Array.from(dayMap.values()).sort((a, b) =>
      a.dayKey.localeCompare(b.dayKey)
    );
    // Sort items inside each day chronologically
    for (const dg of sortedDays) {
      dg.items.sort((a, b) => {
        const da = toDateObject(a.createdAt)?.getTime() || 0;
        const db = toDateObject(b.createdAt)?.getTime() || 0;
        return da - db;
      });
    }
    group.days = sortedDays;
  }

  // Sort period tabs newest first
  return Array.from(periodMap.values()).sort((a, b) =>
    b.periodStart.localeCompare(a.periodStart)
  );
}
