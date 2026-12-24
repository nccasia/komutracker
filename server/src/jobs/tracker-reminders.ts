import { CronJob } from 'cron';
import type { MezonClient } from 'mezon-sdk';
import { setTimeout as delay } from 'node:timers/promises';
import { config } from '../common/config';
import dayjs from '../common/dayjs';
import type { AfkEventRepository, UserActivityRow } from '../repositories/afk-event.repository';
import { formatLocalDate, parseTimestamp, startOfLocalDay } from '../utils/time.util';

const DM_INTERVAL_MS = 50;
const MEZON_ID = /^[1-9]\d{0,19}$/;

export const TRACKER_REMINDER_CHECKPOINTS = {
    '10:30': { cronTime: '30 10 * * 1-5', minimumHours: 1 },
    '13:00': { cronTime: '0 13 * * 1-5', minimumHours: 2 },
} as const;

type Checkpoint = keyof typeof TRACKER_REMINDER_CHECKPOINTS;
type SendDirectMessage = (mezonUserId: string, message: string) => Promise<void>;

type TimesheetEntry = {
    status?: unknown;
    mezonUserId?: unknown;
};

function getRecipients(
    activity: UserActivityRow[],
    checkpoint: Checkpoint,
    mezonUserIds: string[],
) {
    const secondsById = new Map(activity.map((user) => [user.mezonId, Number(user.active_seconds)]));

    const minimumSeconds = dayjs.duration(TRACKER_REMINDER_CHECKPOINTS[checkpoint].minimumHours, 'hour').asSeconds();
    return mezonUserIds.map((mezonUserId) => ({
        mezonUserId,
        activeSeconds: secondsById.get(mezonUserId) ?? 0,
    })).filter(({ activeSeconds }) => activeSeconds < minimumSeconds);
}

export class TrackerReminderJob {
    private bot?: MezonClient;
    private currentBatch = Promise.resolve();
    private readonly jobs: CronJob[];
    private readonly settings;
    private readonly devMezonIds = new Set(config.devMezonIds);

    constructor(private readonly dependencies: {
        afkEventRepository: Pick<AfkEventRepository, 'queryUserActivity'>;
    }) {
        if (!config.trackerReminders) {
            throw new Error('Tracker reminders require MEZON_BOT_ID, MEZON_BOT_TOKEN and TIMESHEET_WFH_URL');
        }
        this.settings = config.trackerReminders;

        const checkpoints = Object.keys(TRACKER_REMINDER_CHECKPOINTS) as Checkpoint[];
        this.jobs = checkpoints.map((checkpoint) => CronJob.from({
            cronTime: TRACKER_REMINDER_CHECKPOINTS[checkpoint].cronTime,
            timeZone: config.timeZone,
            waitForCompletion: true,
            onTick: () => this.queueReminder(checkpoint),
        }));
    }

    start(): void {
        for (const job of this.jobs) job.start();
    }

    stop(): void {
        for (const job of this.jobs) void job.stop();
    }

    async run(
        checkpoint: Checkpoint,
        connectBot: () => Promise<SendDirectMessage>,
        now = dayjs().toDate(),
        fetchTimesheet = fetch,
    ): Promise<{ sent: number; failed: number }> {
        const workDate = formatLocalDate(now);
        const result = { sent: 0, failed: 0 };
        const wfhIds = await this.fetchWorkFromHome(workDate, fetchTimesheet);
        const mezonUserIds = config.mode === 'dev' ? wfhIds.filter((id) => this.devMezonIds.has(id)) : wfhIds;
        if (mezonUserIds.length === 0) return result;

        const checkpointTime = parseTimestamp(`${workDate}T${checkpoint}`);
        const activity = await this.dependencies.afkEventRepository.queryUserActivity(
            startOfLocalDay(workDate),
            checkpointTime.toDate(),
            mezonUserIds,
        );
        const recipients = getRecipients(activity, checkpoint, mezonUserIds);
        if (recipients.length === 0) return result;

        const send = await connectBot();
        const { minimumHours } = TRACKER_REMINDER_CHECKPOINTS[checkpoint];
        const checkpointOffset = checkpointTime.format('Z');
        for (const { mezonUserId, activeSeconds } of recipients) {
            await delay(DM_INTERVAL_MS);
            try {
                const minutes = Math.floor(dayjs.duration(activeSeconds, 'second').asMinutes());
                const message =
                    (config.mode === 'dev' ? '[DEV] Tin nhắn này tới từ môi trường dev, vui lòng bỏ qua! ' : '')
                    + 'KomuTracker nhắc bạn kiểm tra tracker. '
                    + `Tính đến ${checkpoint} (UTC${checkpointOffset}), tracker hôm nay ghi nhận ${minutes} phút hoạt động, dưới mốc ${minimumHours} giờ. `
                    + 'Bạn nhớ bật tracker nếu đang làm việc nhé.';
                await send(mezonUserId, message);
                result.sent++;
            } catch {
                result.failed++;
            }
        }
        return result;
    }

    private async fetchWorkFromHome(day: string, fetchTimesheet: typeof fetch): Promise<string[]> {
        const url = new URL(this.settings.timesheetWfhUrl);
        url.searchParams.set('date', day);
        const response = await fetchTimesheet(url, { signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error(`Timesheet WFH returned HTTP ${response.status}`);
        const payload = await response.json() as { success?: unknown; result?: unknown } | null;
        if (payload?.success !== true || !Array.isArray(payload.result)) {
            throw new Error('Timesheet WFH returned an invalid response');
        }

        const mezonUserIds = new Set<string>();
        let invalidIds = 0;
        for (const entry of payload.result as (TimesheetEntry | null)[]) {
            if (entry?.status !== 'Approved') continue;
            const mezonUserId = typeof entry.mezonUserId === 'string' ? entry.mezonUserId.trim() : '';
            if (!MEZON_ID.test(mezonUserId)) {
                invalidIds++;
                continue;
            }
            mezonUserIds.add(mezonUserId);
        }
        if (invalidIds) console.warn(`Timesheet WFH ${day}: skipped ${invalidIds} approved record(s) without a valid Mezon ID`);
        return [...mezonUserIds];
    }

    private async getBot() {
        if (!this.bot) {
            // The SDK starts a send queue for each client. Reuse it across scheduled runs.
            const { MezonClient } = await import('mezon-sdk');
            const { botId, token } = this.settings;
            this.bot = new MezonClient({ botId, token });
        }
        return this.bot;
    }

    private async sendScheduledReminders(checkpoint: Checkpoint, now: Date): Promise<void> {
        let connectedBot: MezonClient | undefined;
        try {
            const { sent, failed } = await this.run(checkpoint, async () => {
                const client = await this.getBot();
                await client.login().catch(() => { throw new Error('Mezon bot login failed'); });
                connectedBot = client;
                return async (mezonUserId, message) => {
                    const user = await client.users.fetch(mezonUserId);
                    const dm = await user.sendDM({ t: message });
                    if (!MEZON_ID.test(dm.id)) throw new Error('Mezon did not acknowledge the direct message');
                };
            }, now);
            console.log(`tracker reminders ${checkpoint}: ${sent} sent, ${failed} failed`);
        } finally {
            connectedBot?.closeSocket();
        }
    }

    private queueReminder(checkpoint: Checkpoint): Promise<void> {
        const now = dayjs().toDate();
        this.currentBatch = this.currentBatch.then(() => this.sendScheduledReminders(checkpoint, now))
            .catch((error) => {
                console.error(`tracker reminders ${checkpoint} failed:`, error instanceof Error ? error.message : error);
            });
        return this.currentBatch;
    }
}
