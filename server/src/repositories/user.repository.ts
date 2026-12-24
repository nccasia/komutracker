import type { DataSource, Repository } from 'typeorm';
import dayjs from '../common/dayjs';
import { UserEntity, type UserRecord } from '../database/entities';

export class UserRepository {
    private readonly users: Repository<UserRecord>;

    constructor(private readonly dataSource: DataSource) {
        this.users = dataSource.getRepository(UserEntity);
    }

    findByDeviceId(deviceId: string): Promise<UserRecord | null> {
        return this.users.findOneBy({ deviceId });
    }

    registerDevice(deviceId: string): Promise<UserRecord> {
        return this.users.save({
            deviceId,
            name: `device-${deviceId.slice(0, 12)}`,
            email: `${deviceId}@local`,
            mezonId: null,
            authToken: null,
            lastSeenAt: dayjs().toDate(),
        });
    }

    async updateLastSeen(userId: string): Promise<void> {
        await this.users.update(userId, { lastSeenAt: dayjs().toDate() });
    }

    async linkMezonSession(
        userId: string,
        session: Pick<UserRecord, 'deviceId' | 'name' | 'email' | 'mezonId' | 'authToken'>,
    ): Promise<void> {
        if (!session.mezonId) throw new Error('Mezon ID is required to link session');
        const mezonId = session.mezonId;

        await this.dataSource.transaction(async (manager) => {
            // Mezon ID is stable across email changes and identifies the existing session.
            const existing = await manager.findOne(UserEntity, { where: { mezonId } });
            const targetId = existing?.id ?? userId;
            if (existing && existing.id !== userId) await manager.delete(UserEntity, userId);
            await manager.update(UserEntity, targetId, { ...session, lastSeenAt: dayjs().toDate() });
        });
    }

    async revokeSession(userId: string): Promise<void> {
        await this.users.update(userId, { authToken: null });
    }

    async findByHostname(hostname: string): Promise<UserRecord | null> {
        const normalizedHostname = hostname.trim().toLowerCase();
        const user = await this.users.createQueryBuilder('u')
            .where("lower(split_part(u.email, '@', 1)) = :hostname OR lower(u.name) = :hostname", { hostname: normalizedHostname })
            .getOne();
        return user ?? null;
    }
}
