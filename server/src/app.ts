import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { AppDependencies } from './app-dependencies';
import { config } from './common/config';
import { ActivityController } from './controllers/activity.controller';
import { AuthController } from './controllers/auth.controller';
import { ReportController } from './controllers/report.controller';
import { createDataSource } from './database/database';
import { loadAndStartJobs } from './jobs';
import { UserNotFoundError } from './services/report.service';

const API_PREFIX = '/api/0';
const MAX_BODY = '64kb';
const PUBLIC_DIR = path.join(__dirname, '..', '..', '..', 'public');

export function createApp({ services }: Pick<AppDependencies, 'services'>): Express {
    const app = express();

    app.use(express.json({ limit: MAX_BODY }));

    app.use(express.static(PUBLIC_DIR));
    app.get('/', (_request, response) => response.sendFile(path.join(PUBLIC_DIR, 'index.html')));

    app.get('/health', (_request, response) => response.json({ ok: true }));

    app.use(
        API_PREFIX,

        new AuthController({ authService: services.authService }).router,
        new ReportController({ reportService: services.reportService }).router,
        new ActivityController({ authService: services.authService, activityService: services.activityService }).router,
    );

    app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
        const message = error instanceof Error ? error.message : 'Internal server error';
        const status = error instanceof UserNotFoundError ? error.statusCode : /Invalid|requires|Unknown|large/.test(message) ? 400 : 500;
        response.status(status).json({ error: message });
    });

    return app;
}

export async function start(): Promise<ReturnType<Express['listen']>> {
    const dataSource = createDataSource();
    await dataSource.initialize();

    const dependencies = new AppDependencies(dataSource);

    const app = createApp(dependencies);

    const stopJobs = loadAndStartJobs(dependencies);

    const server = app.listen(config.port, config.host, () => {
        console.log(`komutracker API listening on http://${config.host}:${config.port}`);
    });

    server.once('close', stopJobs);
    return server;
}
