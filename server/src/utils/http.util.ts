import type { NextFunction, Request, Response } from 'express';
import type { AuthService, SessionUser } from '../services/auth.service';

export function asyncRoute(handler: (request: Request, response: Response, next: NextFunction) => Promise<void>) {
    return (request: Request, response: Response, next: NextFunction): void => {
        void handler(request, response, next).catch(next);
    };
}

export async function requireSession(
    authService: Pick<AuthService, 'session'>,
    request: Request,
    response: Response,
): Promise<SessionUser | null> {
    const session = await authService.session(request);
    if (!session) response.status(401).json({ error: 'Unauthorized' });
    return session;
}
