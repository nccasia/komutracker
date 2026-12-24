import { Router } from 'express';
import { config } from '../common/config';
import type { AuthService } from '../services/auth.service';
import { asyncRoute, requireSession } from '../utils/http.util';

const LEGACY_OAUTH_CALLBACK_HOST = 'tracker-api.komu.vn';

export function selectOAuthRedirectUri(requestHostname: string): string {
    const hostname = requestHostname.trim().toLowerCase().replace(/\.$/, '');

    // TODO: Remove this legacy redirect URI fallback once deprecated clients use tracker.komu.vn.
    if (hostname === LEGACY_OAUTH_CALLBACK_HOST) {
        return config.oauth.legacyRedirectUri || 'https://tracker-api.komu.vn/api/0/auth/callback';
    }

    return config.oauth.redirectUri;
}

interface AuthControllerDependencies {
    authService: AuthService;
}

export class AuthController {
    readonly router = Router();

    constructor({ authService }: AuthControllerDependencies) {
        this.router.get('/auth/success', (_request, response) => response.json({ message: 'Logged in successfully, welcome to komutracker!' }));

        this.router.get('/auth/callback', asyncRoute(async (request, response) => {
            const redirectUri = selectOAuthRedirectUri(request.hostname);
            const profile = await authService.callback(
                new URL(request.originalUrl, 'http://localhost').searchParams,
                redirectUri,
            );
            response.redirect(`/?username=${profile?.email.split('@')[0] || 'username'}`);
        }));

        this.router.post('/auth', asyncRoute(async (request, response) => {
            const token = await authService.poll(String(request.body?.device_id || ''));
            response.json(token);
        }));

        this.router.delete('/auth', asyncRoute(async (request, response) => {
            const session = await requireSession(authService, request, response);
            if (!session) return;
            await authService.logout(session.id);
            response.status(204).end();
        }));

        this.router.get('/auth/me', asyncRoute(async (request, response) => {
            const session = await requireSession(authService, request, response);
            if (!session) return;
            response.json({ name: session.name, email: session.email });
        }));
    }
}
