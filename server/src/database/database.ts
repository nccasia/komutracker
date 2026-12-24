import 'reflect-metadata';
import path from 'node:path';
import { DataSource } from 'typeorm';
import { config } from '../common/config';
import { AfkEventEntity, UserEntity } from './entities';

export function createDataSource(): DataSource {
    if (!config.databaseUrl) throw new Error('DATABASE_URL is required');
    return new DataSource({
        type: 'postgres',
        url: config.databaseUrl,
        ssl: config.databaseSsl ? { rejectUnauthorized: false } : false,
        synchronize: false,
        migrationsRun: false,
        migrations: [path.join(__dirname, 'src/database/migrations/*.{js,ts}')],
        entities: [UserEntity, AfkEventEntity],
        extra: {
            max: config.databasePoolSize,
            connectionTimeoutMillis: 5000,
            idleTimeoutMillis: 30000,
        },
    });
}
