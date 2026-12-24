import type { AppDependencies } from '../app-dependencies';
import { config } from '../common/config';
import { ActivityCleanupJob } from './cleanup';
import { TrackerReminderJob } from './tracker-reminders';

export function loadAndStartJobs({ repositories }: Pick<AppDependencies, 'repositories'>): () => void {
    const { afkEventRepository } = repositories;
    const jobs: (ActivityCleanupJob | TrackerReminderJob)[] = [
        new ActivityCleanupJob({ afkEventRepository }),
    ];

    if (config.trackerReminders) {
        jobs.push(new TrackerReminderJob({ afkEventRepository }));
    }

    for (const job of jobs) job.start();

    return () => {
        for (const job of jobs) job.stop();
    };
}
