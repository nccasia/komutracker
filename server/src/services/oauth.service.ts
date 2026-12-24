import { config } from '../common/config';

type OAuthTokens = {
    access_token: string;
};

export type UserProfile = {
    mezonId: string;
    name: string;
    email: string;
};

export class OAuthService {
    async completeLogin(
        code: string,
        state: string,
        redirectUri: string,
    ): Promise<{ accessToken: string; profile: UserProfile }> {
        const { access_token: accessToken } = await this.exchangeCode(code, state, redirectUri);
        const profile = await this.fetchProfile(accessToken);
        return { accessToken, profile };
    }

    private profileFrom(value: Record<string, unknown>): UserProfile {
        const email = String(value.email || value.preferred_username || '');
        return {
            mezonId: String(value.user_id || value.sub || value.id || email),
            name: String(value.name || value.username || email || 'User'),
            email: email || 'unknown@local',
        };
    }

    private async exchangeCode(code: string, state: string, redirectUri: string): Promise<OAuthTokens> {
        const { clientId, clientSecret, tokenUrl } = config.oauth;
        if (!clientId || !clientSecret || !redirectUri) {
            throw new Error('Mezon OAuth configuration is incomplete');
        }
        const form = new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            state,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
        });
        const response = await fetch(tokenUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: form,
        });
        if (!response.ok) {
            throw new Error(`Mezon token request failed with HTTP ${response.status}. Details: ${await response.text()}`);
        }
        return response.json() as Promise<OAuthTokens>;
    }

    private async fetchProfile(accessToken: string): Promise<UserProfile> {
        const { clientId, clientSecret, userInfoUrl } = config.oauth;
        let response = await fetch(userInfoUrl, {
            headers: { authorization: `Bearer ${accessToken}` },
        });
        if (!response.ok) {
            const form = new URLSearchParams({
                access_token: accessToken,
                client_id: clientId,
                client_secret: clientSecret,
            });
            response = await fetch(userInfoUrl, {
                method: 'POST',
                headers: { 'content-type': 'application/x-www-form-urlencoded' },
                body: form,
            });
        }
        if (!response.ok) throw new Error(`Mezon profile request failed with HTTP ${response.status}`);
        return this.profileFrom(await response.json() as Record<string, unknown>);
    }
}
