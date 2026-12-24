import type { Dayjs } from 'dayjs';
import { config } from '../common/config';
import dayjs from '../common/dayjs';

export const CALENDAR_DATE_FORMAT = 'YYYY-MM-DD';
const LOCAL_DATE_TIME_FORMAT = 'YYYY-MM-DDTHH:mm:ss.SSS';
const LOCAL_ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/i;

export function formatLocalDate(referenceDate: Date, timeZone = config.timeZone): string {
    return dayjs(referenceDate).tz(timeZone).format(CALENDAR_DATE_FORMAT);
}

function parseLocalTime(value: string, timeZone: string): Dayjs {
    const parsed = dayjs.tz(value, timeZone);
    const previousOffset = parsed.utc().subtract(1, 'day').tz(timeZone).format('Z');
    if (previousOffset === parsed.format('Z')) return parsed;

    // A repeated local time can represent two instants when clocks go back.
    const wallTime = parsed.format(LOCAL_DATE_TIME_FORMAT);
    const earlier = dayjs.utc(`${wallTime}${previousOffset}`).tz(timeZone);
    return earlier.diff(parsed) < 0 && earlier.format(LOCAL_DATE_TIME_FORMAT) === wallTime ? earlier : parsed;
}

export function startOfLocalDay(day: string, timeZone = config.timeZone): Date {
    return parseLocalTime(day, timeZone).toDate();
}

export function getDayBounds(day: string, timeZone = config.timeZone): [start: Date, end: Date] {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('day must use YYYY-MM-DD');
    const calendarDay = dayjs.utc(day, CALENDAR_DATE_FORMAT, true);
    if (!calendarDay.isValid()) throw new Error('Invalid day');

    // Shift the calendar date first, then resolve each midnight with its own offset.
    return [startOfLocalDay(day, timeZone), startOfLocalDay(calendarDay.add(1, 'day').format(CALENDAR_DATE_FORMAT), timeZone)];
}

export function parseTimestamp(value: string, timeZone = config.timeZone): Dayjs {
    if (!LOCAL_ISO_TIMESTAMP.test(value)) return dayjs.utc(value);

    const parsed = value.length === 10 ? dayjs.utc(value, CALENDAR_DATE_FORMAT, true) : dayjs.utc(`${value}Z`);
    return parsed.isValid() ? parseLocalTime(parsed.format(LOCAL_DATE_TIME_FORMAT), timeZone) : parsed;
}

export function parseDateTimeRange(startValue: string, endValue: string, timeZone = config.timeZone): [start: Date, end: Date] {
    const start = parseTimestamp(startValue, timeZone);
    const end = parseTimestamp(endValue, timeZone);
    if (!start.isValid() || !end.isValid() || end.diff(start) <= 0) {
        throw new Error('start and end must be valid ISO timestamps with end after start');
    }
    return [start.toDate(), end.toDate()];
}

export function formatDuration(seconds: number | string): string {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const duration = dayjs.duration(total, 'second');
    const hours = String(Math.floor(duration.asHours())).padStart(2, '0');
    return `${hours}:${duration.format('mm:ss')}`;
}
