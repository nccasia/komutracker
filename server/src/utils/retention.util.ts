import { config } from '../common/config';
import dayjs from '../common/dayjs';
import { CALENDAR_DATE_FORMAT, formatLocalDate, startOfLocalDay } from './time.util';

export const RETAINED_CALENDAR_DAYS = 90;

export type RetentionWindow = {
    start: Date;
    end: Date;
};

export function retentionWindow(referenceDate = dayjs().toDate()): RetentionWindow {
    const today = dayjs.utc(formatLocalDate(referenceDate));

    return {
        start: startOfLocalDay(today.subtract(RETAINED_CALENDAR_DAYS - 1, 'day').format(CALENDAR_DATE_FORMAT)),
        end: startOfLocalDay(today.add(1, 'day').format(CALENDAR_DATE_FORMAT)),
    };
}

export function assertRangeWithinRetention(start: Date, end: Date, referenceDate?: Date): void {
    const retained = retentionWindow(referenceDate);
    if (dayjs(start).isBefore(retained.start) || dayjs(end).isAfter(retained.end)) {
        throw new Error(`Invalid query range: dates must be within the last ${RETAINED_CALENDAR_DAYS} days in ${config.timeZone}`);
    }
}
