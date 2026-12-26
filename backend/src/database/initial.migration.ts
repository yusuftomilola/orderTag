import { MigrationInterface, QueryRunner } from 'typeorm';

export class Initial1766700000000 implements MigrationInterface {
  name = 'Initial1766700000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE merchants (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        business_name varchar(120) NOT NULL,
        email varchar(254) NOT NULL UNIQUE,
        password_hash varchar(255) NOT NULL,
        wallet_address varchar(56),
        vault_contract_address varchar(56) UNIQUE,
        network varchar(16) NOT NULL,
        asset_contract_address varchar(56) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE orders (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id uuid NOT NULL REFERENCES merchants(id),
        order_reference varchar(64) NOT NULL,
        customer_name varchar(120),
        customer_email varchar(254),
        description varchar(500) NOT NULL,
        amount_atomic numeric(39,0) NOT NULL CHECK (amount_atomic > 0),
        asset_code varchar(12) NOT NULL,
        asset_decimals int NOT NULL,
        asset_contract_address varchar(56) NOT NULL,
        muxed_id numeric(20,0) NOT NULL CHECK (muxed_id > 0 AND muxed_id <= 18446744073709551615),
        payment_address varchar(80) NOT NULL UNIQUE,
        status varchar(16) NOT NULL CHECK (status IN ('PENDING','PAID','EXCEPTION','EXPIRED')),
        expires_at timestamptz,
        paid_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_orders_muxed_id UNIQUE (muxed_id),
        CONSTRAINT uq_orders_reference UNIQUE (merchant_id, order_reference),
        CHECK ((status = 'PAID') = (paid_at IS NOT NULL))
      );
      CREATE INDEX ix_orders_merchant ON orders (merchant_id, status, created_at DESC);

      CREATE TABLE payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id uuid NOT NULL REFERENCES merchants(id),
        order_id uuid REFERENCES orders(id),
        outcome varchar(16) NOT NULL
          CHECK (outcome IN ('ACCEPTED','WRONG_AMOUNT','WRONG_ASSET','LATE','DUPLICATE','UNMATCHED')),
        event_id varchar(64) NOT NULL UNIQUE,
        transaction_hash varchar(64) NOT NULL,
        event_index int NOT NULL,
        sender_address varchar(80) NOT NULL,
        destination_contract_address varchar(56) NOT NULL,
        muxed_id numeric(20,0),
        asset_contract_address varchar(56) NOT NULL,
        amount_atomic numeric(39,0) NOT NULL,
        ledger_sequence int NOT NULL,
        ledger_closed_at timestamptz NOT NULL,
        verified_at timestamptz NOT NULL,
        resolved_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (transaction_hash, event_index)
      );
      -- Last line of defence: an order can have at most one accepted payment.
      CREATE UNIQUE INDEX uq_payments_accepted ON payments (order_id) WHERE outcome = 'ACCEPTED';
      CREATE INDEX ix_payments_order ON payments (order_id);
      CREATE INDEX ix_payments_merchant ON payments (merchant_id, ledger_closed_at DESC);

      CREATE TABLE withdrawals (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id uuid NOT NULL REFERENCES merchants(id),
        event_id varchar(64) NOT NULL UNIQUE,
        transaction_hash varchar(64) NOT NULL,
        destination_address varchar(80) NOT NULL,
        amount_atomic numeric(39,0) NOT NULL,
        ledger_sequence int NOT NULL,
        ledger_closed_at timestamptz NOT NULL
      );
      CREATE INDEX ix_withdrawals_merchant ON withdrawals (merchant_id, ledger_closed_at DESC);

      CREATE TABLE sync_state (
        id int PRIMARY KEY CHECK (id = 1),
        last_ledger int NOT NULL,
        gap_from int,
        gap_to int,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE sync_state, withdrawals, payments, orders, merchants');
  }
}
