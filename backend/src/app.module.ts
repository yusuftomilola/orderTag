import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth/auth.controller';
import { CheckoutController } from './checkout/checkout.controller';
import { ClientThrottlerGuard } from './common/client-throttler.guard';
import { config } from './common/config';
import { DashboardController } from './dashboard/dashboard.controller';
import { HealthController } from './dashboard/health.controller';
import { Merchant, Order, Payment, SyncState, Withdrawal } from './database/entities';
import { Initial1766700000000 } from './database/initial.migration';
import { OrdersController } from './orders/orders.controller';
import { ReconcilerService } from './payments/reconciler.service';
import { StellarService } from './stellar/stellar.service';
import { VaultController } from './vault/vault.controller';

const entities = [Merchant, Order, Payment, Withdrawal, SyncState];

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: config.databaseUrl,
      entities,
      migrations: [Initial1766700000000],
      migrationsRun: true,
    }),
    TypeOrmModule.forFeature(entities),
    JwtModule.register({ secret: config.jwtSecret, signOptions: { expiresIn: '7d' } }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
  ],
  controllers: [
    AuthController,
    OrdersController,
    CheckoutController,
    VaultController,
    DashboardController,
    HealthController,
  ],
  providers: [StellarService, ReconcilerService, { provide: APP_GUARD, useClass: ClientThrottlerGuard }],
})
export class AppModule {}
