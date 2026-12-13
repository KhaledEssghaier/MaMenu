import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { EstablishmentsModule } from './modules/establishments/establishments.module.js';
import { MenuModule } from './modules/menu/menu.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    DatabaseModule,
    // Modules métier : chacun pourra devenir un microservice plus tard.
    AuthModule,
    EstablishmentsModule,
    MenuModule,
    OrdersModule,
    NotificationsModule,
    ReviewsModule,
    BillingModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
