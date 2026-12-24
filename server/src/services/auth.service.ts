import type { Request } from 'express';
import crypto from 'node:crypto';
import { TtlCache } from '../common/cache';
import { config } from '../common/config';
import type { UserRecord } from '../database/entities';
import type { UserRepository } from '../repositories/user.repository';
import type { OAuthService, UserProfile } from './oauth.service';

export type SessionUser = {
    id: string;
    name: string;
    email: string;
    deviceId: string;
    authToken: string | null;
};

function bearer(request: Request): string | null {
    const value = request.header('authorization') || '';
    const match = value.match(/^Bearer\s+(.+)$/i);
    return match ? match[1] : null;
}

function sameToken(expected: string | null, actual: string | null): boolean {
    if (!expected || !actual) return false;
    const expectedBuffer = Buffer.from(expected);
    const actualBuffer = Buffer.from(actual);
    return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

export class AuthService {
    private readonly cache = new TtlCache<SessionUser>(60000, 10000);

    constructor(private readonly dependencies: {
        userRepository: UserRepository;
        oauthService: Pick<OAuthService, 'completeLogin'>;
    }) {}

    private async ensureUser(deviceId: string): Promise<UserRecord> {
        if (!deviceId) throw new Error('device_id is required');
        const { userRepository } = this.dependencies;
        const user = await userRepository.findByDeviceId(deviceId);
        if (!user) return userRepository.registerDevice(deviceId);
        await userRepository.updateLastSeen(user.id);
        return user;
    }

    async poll(deviceId: string): Promise<string | null> {
        const user = await this.ensureUser(deviceId);
        return config.authToken || user.authToken || null;
    }

    async callback(query: URLSearchParams, redirectUri: string): Promise<UserProfile> {
        const { userRepository, oauthService } = this.dependencies;
        const deviceId = query.get('state');
        const code = query.get('code');
        if (!deviceId || deviceId.length > 128 || !code) throw new Error('Mezon callback requires device state and code');
        const user = await userRepository.findByDeviceId(deviceId);
        if (!user) throw new Error('Unknown device login request');
        const { accessToken, profile } = await oauthService.completeLogin(code, deviceId, redirectUri);

        await userRepository.linkMezonSession(user.id, { deviceId, ...profile, authToken: accessToken });
        this.cache.clear();
        return profile;
    }

    async session(request: Request): Promise<SessionUser | null> {
        const { userRepository } = this.dependencies;
        const { authToken } = config;
        const deviceId = request.header('device-id');
        const token = bearer(request);
        if (!deviceId || !token) return null;
        const cached = this.cache.get(deviceId);
        if (cached && sameToken(authToken || cached.authToken, token)) return cached;
        const user = await userRepository.findByDeviceId(deviceId);
        if (!user) return null;
        if (!sameToken(authToken || user.authToken, token)) return null;
        const value: SessionUser = { id: user.id, name: user.name, email: user.email, deviceId, authToken: user.authToken };
        this.cache.set(deviceId, value);
        return value;
    }

    async logout(userId: string): Promise<void> {
        await this.dependencies.userRepository.revokeSession(userId);
        this.cache.clear();
    }
}
