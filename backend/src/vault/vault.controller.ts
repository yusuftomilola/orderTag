import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { StrKey } from '@stellar/stellar-sdk';
import { In, Repository } from 'typeorm';
import { z } from 'zod';
import { AuthGuard, CurrentMerchant } from '../auth/auth.guard';
import { fromAtomic, toAtomic } from '../common/amount';
import { config } from '../common/config';
import { isUniqueViolation } from '../common/db-errors';
import { signedSchema } from '../common/schemas';
import { ZodPipe } from '../common/zod.pipe';
import { Merchant, Payment, Withdrawal } from '../database/entities';
import { ReconcilerService } from '../payments/reconciler.service';
import { StellarService } from '../stellar/stellar.service';

const isAccount = (v: string) => StrKey.isValidEd25519PublicKey(v);
const deploySchema = z.object({ wallet: z.string().refine(isAccount, 'Connect a valid Stellar account') });
const withdrawSchema = z.object({
  to: z.string().trim().refine(isAccount, 'Enter a valid G... address'),
  amount: z.string(),
});
const recoverSchema = z.object({
  token: z.string().refine((v) => StrKey.isValidContract(v), 'Unknown token'),
  // Smallest units, exactly as listed by GET /vault.
  amountAtomic: z.string().regex(/^[1-9]\d{0,37}$/, 'Invalid amount'),
});
const submitRecoverSchema = recoverSchema.merge(signedSchema);
const submitWithdrawSchema = withdrawSchema.merge(signedSchema);

@Controller('vault')
@UseGuards(AuthGuard)
export class VaultController {
  constructor(
    @InjectRepository(Merchant) private readonly merchants: Repository<Merchant>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(Withdrawal) private readonly withdrawals: Repository<Withdrawal>,
    private readonly stellar: StellarService,
    private readonly reconciler: ReconcilerService,
  ) {}

  @Get()
  async view(@CurrentMerchant() merchant: Merchant) {
    const vault = merchant.vaultContractAddress;
    const [balance, withdrawals] = await Promise.all([
      vault ? this.stellar.usdcBalance(vault) : null,
      this.withdrawals.find({ where: { merchantId: merchant.id }, order: { ledgerClosedAt: 'DESC' }, take: 50 }),
    ]);
    const refunds = await this.payments.findBy({
      merchantId: merchant.id,
      refundTransactionHash: In(withdrawals.map((w) => w.transactionHash)),
    });
    const refundHashes = new Set(refunds.map((p) => p.refundTransactionHash));
    return {
      address: vault,
      walletAddress: merchant.walletAddress,
      network: merchant.network,
      assetCode: config.assetCode,
      assetContractAddress: merchant.assetContractAddress,
      balance: balance === null ? null : fromAtomic(balance, config.assetDecimals),
      withdrawals: withdrawals.map((w) => ({
        id: w.id,
        transactionHash: w.transactionHash,
        destinationAddress: w.destinationAddress,
        amount: fromAtomic(w.amountAtomic, config.assetDecimals),
        ledgerClosedAt: w.ledgerClosedAt,
        isRefund: refundHashes.has(w.transactionHash),
      })),
    };
  }

  @Post('deploy/prepare')
  @HttpCode(200)
  async prepareDeploy(
    @CurrentMerchant() merchant: Merchant,
    @Body(new ZodPipe(deploySchema)) { wallet }: z.infer<typeof deploySchema>,
  ) {
    this.assertNoVault(merchant);
    return { xdr: await this.stellar.prepare(wallet, this.stellar.deployVault(wallet, merchant.id)) };
  }

  /**
   * The signed operation must match our contract hash and constructor arguments,
   * so a successful result is a genuine vault owned by the signing wallet.
   */
  @Post('deploy/submit')
  @HttpCode(200)
  async submitDeploy(
    @CurrentMerchant() merchant: Merchant,
    @Body(new ZodPipe(signedSchema)) { signedXdr }: z.infer<typeof signedSchema>,
  ) {
    this.assertNoVault(merchant);
    let wallet = '';
    const result = await this.stellar.submit(signedXdr, (source) => {
      wallet = source;
      return this.stellar.deployVault(source, merchant.id);
    });
    if (result.status === 'SUCCESS' && result.returnValue) {
      try {
        await this.merchants.update(merchant.id, {
          walletAddress: wallet,
          vaultContractAddress: this.stellar.addressFrom(result.returnValue),
        });
      } catch (e) {
        if (isUniqueViolation(e)) throw new ConflictException('This vault is already registered');
        throw e;
      }
    }
    return { hash: result.hash, status: result.status };
  }

  @Post('withdraw/prepare')
  @HttpCode(200)
  async prepareWithdraw(
    @CurrentMerchant() merchant: Merchant,
    @Body(new ZodPipe(withdrawSchema)) body: z.infer<typeof withdrawSchema>,
  ) {
    const { vault, wallet } = this.requireVault(merchant);
    const amount = this.amount(body.amount);
    const [available, destination] = await Promise.all([
      this.stellar.usdcBalance(vault),
      this.stellar.usdcBalance(body.to),
    ]);
    if (destination === null) throw new BadRequestException('The destination account has no USDC trustline');
    if (available === null || amount > available) {
      throw new BadRequestException('The amount is more than the vault balance');
    }
    return { xdr: await this.stellar.prepare(wallet, this.stellar.withdraw(vault, body.to, amount)) };
  }

  @Post('withdraw/submit')
  @HttpCode(200)
  async submitWithdraw(
    @CurrentMerchant() merchant: Merchant,
    @Body(new ZodPipe(submitWithdrawSchema)) body: z.infer<typeof submitWithdrawSchema>,
  ) {
    const { vault } = this.requireVault(merchant);
    const result = await this.stellar.submit(body.signedXdr, () =>
      this.stellar.withdraw(vault, body.to, this.amount(body.amount)),
    );
    if (result.ledger) await this.reconciler.tryProcessLedger(result.ledger);
    return { hash: result.hash, status: result.status };
  }

  /** Lists tokens other than USDC that customers sent to the vault by mistake. */
  @Get('other-tokens')
  async otherTokens(@CurrentMerchant() merchant: Merchant) {
    const { vault } = this.requireVault(merchant);
    const rows = await this.payments
      .createQueryBuilder('p')
      .select('p.assetContractAddress', 'token')
      .where('p.merchantId = :id AND p.outcome = :outcome', { id: merchant.id, outcome: 'WRONG_ASSET' })
      .groupBy('p.assetContractAddress')
      .orderBy('max(p.ledgerClosedAt)', 'DESC')
      .limit(10)
      .getRawMany<{ token: string }>();
    // Anyone can make a token, so one that misbehaves is skipped.
    const balances = await Promise.all(
      rows.map(async ({ token }) => ({
        token,
        balance: await this.stellar.tokenBalance(token, vault).catch(() => 0n),
      })),
    );
    const held = balances.filter((b) => b.balance > 0n);
    return {
      canRecover: held.length > 0 && (await this.stellar.canRecover(vault)),
      tokens: held.map(({ token, balance }) => {
        const isXlm = token === config.xlmContract;
        return {
          token,
          code: isXlm ? 'XLM' : null,
          amount: isXlm ? fromAtomic(balance, config.assetDecimals) : balance.toString(),
          amountAtomic: balance.toString(),
        };
      }),
    };
  }

  /** Sends a mistaken token to the authorized wallet, from where it can be refunded. */
  @Post('recover/prepare')
  @HttpCode(200)
  async prepareRecover(
    @CurrentMerchant() merchant: Merchant,
    @Body(new ZodPipe(recoverSchema)) body: z.infer<typeof recoverSchema>,
  ) {
    const { vault, wallet } = this.requireVault(merchant);
    const operation = this.stellar.recover(vault, body.token, wallet, BigInt(body.amountAtomic));
    return { xdr: await this.stellar.prepare(wallet, operation) };
  }

  @Post('recover/submit')
  @HttpCode(200)
  async submitRecover(
    @CurrentMerchant() merchant: Merchant,
    @Body(new ZodPipe(submitRecoverSchema)) body: z.infer<typeof submitRecoverSchema>,
  ) {
    const { vault, wallet } = this.requireVault(merchant);
    const { hash, status } = await this.stellar.submit(body.signedXdr, () =>
      this.stellar.recover(vault, body.token, wallet, BigInt(body.amountAtomic)),
    );
    return { hash, status };
  }

  private amount(value: string): bigint {
    let amount: bigint;
    try {
      amount = toAtomic(value, config.assetDecimals);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    if (amount <= 0n) throw new BadRequestException('Amount must be greater than zero');
    return amount;
  }

  private assertNoVault(merchant: Merchant) {
    if (merchant.vaultContractAddress) throw new ConflictException('Your vault is already set up');
  }

  private requireVault(merchant: Merchant): { vault: string; wallet: string } {
    if (!merchant.vaultContractAddress || !merchant.walletAddress) {
      throw new BadRequestException('Set up your vault first');
    }
    return { vault: merchant.vaultContractAddress, wallet: merchant.walletAddress };
  }
}
