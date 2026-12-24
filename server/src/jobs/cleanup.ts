import { CronJob } from 'cron';
import { config } from '../common/config';
import type { AfkEventRepository } from '../repositories/afk-event.repository';
import { retentionWindow } from '../utils/retention.util';

export const ACTIVITY_CLEANUP_SCHEDULE = '0 1 * * *';

export class ActivityCleanupJob {
    private readonly job: CronJob;

    constructor(private readonly dependencies: {
        afkEventRepository: Pick<AfkEventRepository, 'deleteEventsBefore'>
    }) {
        this.job = CronJob.from({
            cronTime: ACTIVITY_CLEANUP_SCHEDULE,
            timeZone: config.timeZone,
            waitForCompletion: true,
            onTick: async () => {
                try {
                    const deleted = await this.run();
                    console.log(`activity cleanup removed ${deleted} expired event(s)`);
                } catch (error) {
                    console.error('activity cleanup failed:', error instanceof Error ? error.message : error);
                }
            },
        });
    }

    start(): void {
        this.job.start();
    }

    stop(): void {
        void this.job.stop();
    }

    run(now?: Date): Promise<number> {
        return this.dependencies.afkEventRepository.deleteEventsBefore(retentionWindow(now).start);
    }
}
