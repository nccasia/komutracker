import { config } from '../common/config';
import dayjs from '../common/dayjs';
import type { AfkEventRepository } from '../repositories/afk-event.repository';
import { parseTimestamp } from '../utils/time.util';

export type AfkHeartbeat = {
    timestamp: string;
    duration?: number;
    data: { status?: string };
};

export class ActivityService {
    constructor(private readonly dependencies: {
        afkEventRepository: Pick<AfkEventRepository, 'mergeOrInsertEvent'>
    }) {}

    async heartbeat(userId: string, value: AfkHeartbeat): Promise<void> {
        if (!value || !value.timestamp || !value.data) throw new Error('Invalid AFK event');
        const status = value.data.status;
        const duration = Number(value.duration || 0);
        const start = parseTimestamp(value.timestamp);
        if (status !== 'afk' && status !== 'not-afk') {
            throw new Error('Invalid AFK event');
        }
        if (!Number.isFinite(duration) || duration < 0 || !start.isValid()) throw new Error('Invalid AFK event');
        const startAt = start.toDate();
        const endAt = start.add(duration, 'second').toDate();
        const mergeWindowMs = dayjs.duration(Math.max(0, config.mergeWindowSeconds), 'second').asMilliseconds();

        await this.dependencies.afkEventRepository.mergeOrInsertEvent({ userId, status, startAt, endAt }, mergeWindowMs);
    }
}
