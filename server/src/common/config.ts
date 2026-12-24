import 'dotenv/config';

function loadConfig() {
    const mode = process.env.MODE?.trim().toLowerCase() || 'dev';
    if (mode !== 'dev' && mode !== 'production') throw new Error('MODE must be dev or production');

    const timeZone = process.env.TIME_ZONE?.trim() || 'Asia/Ho_Chi_Minh';
    try {
        new Intl.DateTimeFormat('en', { timeZone });
    } catch {
        throw new Error(`Invalid TIME_ZONE: ${timeZone}`);
    }

    const botId = process.env.MEZON_BOT_ID?.trim();
    const botToken = process.env.MEZON_BOT_TOKEN?.trim();
    const timesheetWfhUrl = process.env.TIMESHEET_WFH_URL?.trim();
    const trackerReminders = botId && botToken && timesheetWfhUrl
        ? Object.freeze({ botId, token: botToken, timesheetWfhUrl })
        : undefined;

    return Object.freeze({
        mode,
        timeZone,
        devMezonIds: Object.freeze((process.env.DEV_MEZON_IDS || '').split(',').map((id) => id.trim()).filter(Boolean)),
        port: Number(process.env.PORT || 5678),
        host: process.env.HOST || '127.0.0.1',
        databaseUrl: process.env.DATABASE_URL || '',
        databaseSsl: process.env.DATABASE_SSL === 'true',
        databasePoolSize: Number(process.env.DATABASE_POOL_SIZE || 20),
        authToken: process.env.AUTH_TOKEN || '',
        reportApiKey: process.env.REPORT_API_KEY || 'secret-key',
        mergeWindowSeconds: Number(process.env.MERGE_WINDOW_SECONDS || 370),
        trackerReminders,
        oauth: Object.freeze({
            clientId: process.env.MEZON_CLIENT_ID || process.env.OAUTH_CLIENT_ID || '',
            clientSecret: process.env.MEZON_CLIENT_SECRET || process.env.OAUTH_CLIENT_SECRET || '',
            tokenUrl: process.env.MEZON_TOKEN_URL || 'https://oauth2.mezon.ai/oauth2/token',
            userInfoUrl: process.env.MEZON_USERINFO_URL || 'https://oauth2.mezon.ai/userinfo',
            redirectUri: process.env.MEZON_REDIRECT_URI || process.env.OAUTH_REDIRECT_URI || '',
            legacyRedirectUri: process.env.MEZON_LEGACY_REDIRECT_URI
                || 'https://tracker-api.komu.vn/api/0/auth/callback',
        }),
    });
}

export const config = loadConfig();
