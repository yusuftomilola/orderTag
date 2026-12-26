import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type OrderStatus = 'PENDING' | 'PAID' | 'EXCEPTION' | 'EXPIRED';
export type PaymentOutcome = 'ACCEPTED' | 'WRONG_AMOUNT' | 'WRONG_ASSET' | 'LATE' | 'DUPLICATE' | 'UNMATCHED';

// PostgreSQL numeric and bigint columns arrive as strings, which keeps 64-bit
// identifiers and amounts exact.

@Entity('merchants')
export class Merchant {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('varchar', { name: 'business_name' }) businessName: string;
  @Column('varchar') email: string;
  @Column('varchar', { name: 'password_hash', select: false }) passwordHash: string;
  @Column('varchar', { name: 'wallet_address', nullable: true }) walletAddress: string | null;
  @Column('varchar', { name: 'vault_contract_address', nullable: true }) vaultContractAddress: string | null;
  @Column('varchar') network: string;
  @Column('varchar', { name: 'asset_contract_address' }) assetContractAddress: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid', { name: 'merchant_id' }) merchantId: string;
  @ManyToOne(() => Merchant) @JoinColumn({ name: 'merchant_id' }) merchant?: Merchant;
  @Column('varchar', { name: 'order_reference' }) orderReference: string;
  @Column('varchar', { name: 'customer_name', nullable: true }) customerName: string | null;
  @Column('varchar', { name: 'customer_email', nullable: true }) customerEmail: string | null;
  @Column('varchar') description: string;
  @Column('numeric', { name: 'amount_atomic' }) amountAtomic: string;
  @Column('varchar', { name: 'asset_code' }) assetCode: string;
  @Column('int', { name: 'asset_decimals' }) assetDecimals: number;
  @Column('varchar', { name: 'asset_contract_address' }) assetContractAddress: string;
  @Column('numeric', { name: 'muxed_id' }) muxedId: string;
  @Column('varchar', { name: 'payment_address' }) paymentAddress: string;
  @Column('varchar') status: OrderStatus;
  @Column('timestamptz', { name: 'expires_at', nullable: true }) expiresAt: Date | null;
  @Column('timestamptz', { name: 'paid_at', nullable: true }) paidAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid', { name: 'merchant_id' }) merchantId: string;
  @Column('uuid', { name: 'order_id', nullable: true }) orderId: string | null;
  @ManyToOne(() => Order) @JoinColumn({ name: 'order_id' }) order?: Order | null;
  @Column('varchar') outcome: PaymentOutcome;
  @Column('varchar', { name: 'event_id' }) eventId: string;
  @Column('varchar', { name: 'transaction_hash' }) transactionHash: string;
  @Column('int', { name: 'event_index' }) eventIndex: number;
  @Column('varchar', { name: 'sender_address' }) senderAddress: string;
  @Column('varchar', { name: 'destination_contract_address' }) destinationContractAddress: string;
  @Column('numeric', { name: 'muxed_id', nullable: true }) muxedId: string | null;
  @Column('varchar', { name: 'asset_contract_address' }) assetContractAddress: string;
  @Column('numeric', { name: 'amount_atomic' }) amountAtomic: string;
  @Column('int', { name: 'ledger_sequence' }) ledgerSequence: number;
  @Column('timestamptz', { name: 'ledger_closed_at' }) ledgerClosedAt: Date;
  @Column('timestamptz', { name: 'verified_at' }) verifiedAt: Date;
  @Column('timestamptz', { name: 'resolved_at', nullable: true }) resolvedAt: Date | null;
  /** Set just before a refund is sent. It is only done once `refundedAt` is set too. */
  @Column('varchar', { name: 'refund_transaction_hash', nullable: true }) refundTransactionHash: string | null;
  @Column('timestamptz', { name: 'refund_started_at', nullable: true }) refundStartedAt: Date | null;
  @Column('timestamptz', { name: 'refunded_at', nullable: true }) refundedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity('withdrawals')
export class Withdrawal {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid', { name: 'merchant_id' }) merchantId: string;
  @Column('varchar', { name: 'event_id' }) eventId: string;
  @Column('varchar', { name: 'transaction_hash' }) transactionHash: string;
  @Column('varchar', { name: 'destination_address' }) destinationAddress: string;
  @Column('numeric', { name: 'amount_atomic' }) amountAtomic: string;
  @Column('int', { name: 'ledger_sequence' }) ledgerSequence: number;
  @Column('timestamptz', { name: 'ledger_closed_at' }) ledgerClosedAt: Date;
}

/** Single row recording how far the event scanner has read. */
@Entity('sync_state')
export class SyncState {
  @PrimaryColumn('int') id: number;
  @Column('int', { name: 'last_ledger' }) lastLedger: number;
  @Column('int', { name: 'gap_from', nullable: true }) gapFrom: number | null;
  @Column('int', { name: 'gap_to', nullable: true }) gapTo: number | null;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}
