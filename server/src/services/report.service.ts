import dayjs from '../common/dayjs';
import type { AfkEventRepository, EventDetail, UserActivityRow } from '../repositories/afk-event.repository';
import type { UserRepository } from '../repositories/user.repository';
import { assertRangeWithinRetention } from '../utils/retention.util';
import { formatDuration, getDayBounds, parseDateTimeRange } from '../utils/time.util';

export type UserDayReport = Omit<UserActivityRow, 'active_seconds'> & {
    active_time: string;
};

export class UserNotFoundError extends Error {
    statusCode = 404;

    constructor() {
        super('User not found');
    }
}

export class ReportService {
    private readonly now: () => Date;

    constructor(private readonly dependencies: {
        userRepository: Pick<UserRepository, 'findByHostname'>;
        afkEventRepository: Pick<AfkEventRepository, 'queryUserActivity' | 'findEventsForUser'>;
        now?: () => Date;
    }) {
        this.now = dependencies.now ?? (() => dayjs().toDate());
    }

    async usersForDay(day: string): Promise<UserDayReport[]> {
        const [start, end] = getDayBounds(day);
        assertRangeWithinRetention(start, end, this.now());
        const rows = await this.dependencies.afkEventRepository.queryUserActivity(start, end);
        return rows.map((row) => ({
            ...row,
            active_time: formatDuration(row.active_seconds),
        }));
    }

    async eventsForHostname(hostname: string, startValue: string, endValue: string): Promise<EventDetail[]> {
        const normalizedHostname = hostname.trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9._-]{0,127}$/.test(normalizedHostname)) throw new Error('Invalid hostname');
        const [start, end] = parseDateTimeRange(startValue, endValue);
        assertRangeWithinRetention(start, end, this.now());
        const user = await this.dependencies.userRepository.findByHostname(normalizedHostname);
        if (!user) throw new UserNotFoundError();

        return this.dependencies.afkEventRepository.findEventsForUser(user.id, start, end);
    }
}
