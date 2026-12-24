import type { DataSource } from 'typeorm';
import { AfkEventRepository } from './repositories/afk-event.repository';
import { UserRepository } from './repositories/user.repository';
import { ActivityService } from './services/activity.service';
import { AuthService } from './services/auth.service';
import { OAuthService } from './services/oauth.service';
import { ReportService } from './services/report.service';

export class AppDependencies {
    readonly repositories;
    readonly services;

    constructor(dataSource: DataSource) {
        const userRepository = new UserRepository(dataSource);
        const afkEventRepository = new AfkEventRepository(dataSource);

        this.repositories = { userRepository, afkEventRepository };

        const oauthService = new OAuthService();

        this.services = {
            oauthService,
            authService: new AuthService({
                userRepository,
                oauthService
            }),
            activityService: new ActivityService({ afkEventRepository }),
            reportService: new ReportService({ 
                userRepository,
                afkEventRepository 
            }),
        };
    }
}
