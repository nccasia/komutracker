import { Any, LessThan, MoreThan } from 'typeorm';
import type { DataSource, Repository } from 'typeorm';
import dayjs from '../common/dayjs';
import { AfkEventEntity, UserEntity, type AfkEventRecord, type UserRecord } from '../database/entities';

export type UserActivityRow = {
    userId: string;
    email: string;
    mezonId: string | null;
    name: string;
    active_seconds: number | string;
};

export type EventDetail = {
    id: string;
    status: AfkEventRecord['status'];
    startAt: Date;
    endAt: Date;
};

export function intervalGapMs(
    firstStart: Date,
    firstEnd: Date,
    secondStart: Date,
    secondEnd: Date,
): number {
    return Math.max(
        dayjs(secondStart).diff(firstEnd),
        dayjs(firstStart).diff(secondEnd),
        0,
    );
}

export class AfkEventRepository {
    private readonly afkEvents: Repository<AfkEventRecord>;
    private readonly users: Repository<UserRecord>;

    constructor(private readonly dataSource: DataSource) {
        this.afkEvents = dataSource.getRepository(AfkEventEntity);
        this.users = dataSource.getRepository(UserEntity);
    }

    async mergeOrInsertEvent(
        event: Pick<AfkEventRecord, 'userId' | 'status' | 'startAt' | 'endAt'>,
        mergeWindowMs: number,
    ): Promise<void> {
        const { userId, status, startAt, endAt } = event;
        await this.dataSource.transaction(async (manager) => {
            const repository = manager.getRepository(AfkEventEntity);
            const latest = await repository.createQueryBuilder('event')
                .where('event.user_id = :userId', { userId })
                .orderBy('event.end_at', 'DESC')
                .addOrderBy('event.start_at', 'DESC')
                .addOrderBy('event.id', 'DESC')
                .limit(1)
                .setLock('pessimistic_write')
                .getOne();

            const gapMs = latest
                ? intervalGapMs(latest.startAt, latest.endAt, startAt, endAt)
                : Number.POSITIVE_INFINITY;
            if (latest && latest.status === status && gapMs <= mergeWindowMs) {
                await repository.update(latest.id, {
                    startAt: startAt < latest.startAt ? startAt : latest.startAt,
                    endAt: endAt > latest.endAt ? endAt : latest.endAt,
                });
                return;
            }
            await repository.insert(event);
        });
    }

    queryUserActivity(start: Date, end: Date, mezonIds?: string[]): Promise<UserActivityRow[]> {
        // Count only the portion of each event that overlaps the requested range.
        const overlapStart = `GREATEST(e.startAt, CAST(:start AS timestamptz))`;
        const overlapEnd = `LEAST(e.endAt, CAST(:end AS timestamptz))`;

        const eventOverlapSeconds = `
            EXTRACT(EPOCH FROM (${overlapEnd} - ${overlapStart}))
        `;

        const totalActiveSeconds = `
            COALESCE(
                SUM(${eventOverlapSeconds}) FILTER (WHERE e.userId IS NOT NULL),
                0
            )::double precision
        `;

        const query = this.users.createQueryBuilder('u')
            .select('u.id', 'userId')
            .addSelect('u.email', 'email')
            .addSelect('u.mezonId', 'mezonId')
            .addSelect('u.name', 'name')
            .addSelect(totalActiveSeconds, 'active_seconds')
            .setParameters({ start, end })
            .leftJoin(AfkEventEntity.options.name, 'e', `
                e.userId = u.id
                AND e.status = :status
                AND e.startAt < :end
                AND e.endAt > :start
            `, { status: 'not-afk' })
            .groupBy('u.id')
            .orderBy('u.name', 'ASC')
            .addOrderBy('u.email', 'ASC');

        if (mezonIds) query.where({ mezonId: Any(mezonIds) });
        return query.getRawMany<UserActivityRow>();
    }

    findEventsForUser(userId: string, start: Date, end: Date): Promise<EventDetail[]> {
        return this.afkEvents.createQueryBuilder('e')
            .select('CAST(e.id AS text)', 'id')
            .addSelect('e.status', 'status')
            .addSelect('e.startAt', 'startAt')
            .addSelect('e.endAt', 'endAt')
            .where({ userId, startAt: LessThan(end), endAt: MoreThan(start) })
            .orderBy('e.startAt', 'ASC')
            .addOrderBy('id', 'ASC')
            .getRawMany<EventDetail>();
    }

    async deleteEventsBefore(cutoff: Date): Promise<number> {
        const result = await this.afkEvents.createQueryBuilder()
            .delete()
            .where('end_at < :cutoff', { cutoff })
            .execute();
        return result.affected || 0;
    }
}
