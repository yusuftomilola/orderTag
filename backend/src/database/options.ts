import type { DataSourceOptions } from 'typeorm';
import { config } from '../common/config';
import { Merchant, Order, Payment, SyncState, Withdrawal } from './entities';
import { Initial1766700000000 } from './initial.migration';

export const entities = [Merchant, Order, Payment, Withdrawal, SyncState];

export const databaseOptions: DataSourceOptions = {
  type: 'postgres',
  url: config.databaseUrl,
  entities,
  migrations: [Initial1766700000000],
  migrationsRun: true,
};
