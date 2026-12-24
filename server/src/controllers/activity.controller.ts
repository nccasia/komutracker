import { Router } from 'express';
import type { ActivityService } from '../services/activity.service';
import type { AuthService } from '../services/auth.service';
import { asyncRoute, requireSession } from '../utils/http.util';

interface ActivityControllerDependencies {
    authService: Pick<AuthService, 'session'>;
    activityService: Pick<ActivityService, 'heartbeat'>;
}

export class ActivityController {
    readonly router = Router();

    constructor({ authService, activityService }: ActivityControllerDependencies) {
        this.router.post('/buckets/:bucketId', asyncRoute(async (request, response) => {
            const session = await requireSession(authService, request, response);
            if (!session) return;
            response.status(201).json({ ok: true });
        }));

        this.router.post('/buckets/:bucketId/heartbeat', asyncRoute(async (request, response) => {
            const session = await requireSession(authService, request, response);
            if (!session) return;
            const input = request.body;
            if (input?.data?.status) {
                await activityService.heartbeat(session.id, input);
            }
            response.json({ ok: true });
        }));
    }
}
