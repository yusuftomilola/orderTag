import { MigrationInterface, QueryRunner } from 'typeorm';

export class Refunds1766800000000 implements MigrationInterface {
  name = 'Refunds1766800000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE payments
        ADD COLUMN refund_transaction_hash varchar(64) UNIQUE,
        ADD COLUMN refund_started_at timestamptz,
        ADD COLUMN refunded_at timestamptz,
        ADD CHECK (refunded_at IS NULL OR refund_transaction_hash IS NOT NULL),
        ADD CHECK (refund_transaction_hash IS NULL OR outcome <> 'ACCEPTED');
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(
      'ALTER TABLE payments DROP COLUMN refunded_at, DROP COLUMN refund_started_at, DROP COLUMN refund_transaction_hash',
    );
  }
}
