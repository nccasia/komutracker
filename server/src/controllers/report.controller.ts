import { Router, type Request } from 'express';
import crypto from 'node:crypto';
import { config } from '../common/config';
import type { ReportService } from '../services/report.service';
import { asyncRoute } from '../utils/http.util';

function hasReportApiKey(request: Request): boolean {
    const configuredKey = config.reportApiKey;
    const suppliedKey = request.header('x-api-key');
    if (!configuredKey || !suppliedKey) return false;
    const expected = Buffer.from(configuredKey);
    const actual = Buffer.from(suppliedKey);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

interface ReportControllerDependencies {
    reportService: ReportService;
}

export class ReportController {
    readonly router = Router();

    constructor({ reportService }: ReportControllerDependencies) {
        this.router.get('/reports/users', asyncRoute(async (request, response) => {
            if (!hasReportApiKey(request)) {
                response.status(401).json({ error: 'Invalid report API key' });
                return;
            }
            response.json(await reportService.usersForDay(String(request.query.day || '')));
        }));

        this.router.get('/users/:hostname/events', asyncRoute(async (request, response) => {
            response.json(await reportService.eventsForHostname(
                String(request.params.hostname),
                String(request.query.start || ''),
                String(request.query.end || ''),
            ));
        }));
    }
}
