import { createHash } from 'node:crypto';
import { BadRequestException, HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  Address,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { config } from '../common/config';

export interface SubmitResult {
  hash: string;
  /** PENDING means the network accepted it but it has not closed yet. */
  status: 'SUCCESS' | 'PENDING';
  ledger?: number;
  returnValue?: xdr.ScVal;
}

type SorobanOperation = ReturnType<typeof Operation.invokeContractFunction>;

@Injectable()
export class StellarService {
  private readonly logger = new Logger(StellarService.name);
  readonly server = new rpc.Server(config.rpcUrl);

  /** Builds and simulates a transaction for the user's wallet to sign. */
  async prepare(source: string, operation: SorobanOperation, expiresAt?: Date | null): Promise<string> {
    const account = await this.server.getAccount(source).catch((e: unknown) => {
      if (String(e).includes('not found')) {
        throw new BadRequestException('This wallet has no Testnet account yet. Fund it with Testnet XLM first.');
      }
      throw this.unavailable(e);
    });
    const now = Math.floor(Date.now() / 1000);
    const maxTime = Math.min(now + 300, expiresAt ? Math.floor(expiresAt.getTime() / 1000) : Infinity);
    const tx = new TransactionBuilder(account, {
      fee: '10000',
      networkPassphrase: config.networkPassphrase,
      timebounds: { minTime: 0, maxTime },
    })
      .addOperation(operation)
      .build();

    const simulation = await this.server.simulateTransaction(tx).catch((e) => {
      throw this.unavailable(e);
    });
    if (rpc.Api.isSimulationError(simulation)) {
      this.logger.warn(`Simulation failed: ${simulation.error}`);
      throw new BadRequestException(
        'The network rejected this transaction during simulation. Check the balance and amount.',
      );
    }
    return rpc.assembleTransaction(tx, simulation).build().toXdr();
  }

  /**
   * Submits a wallet-signed transaction after checking that it performs exactly
   * the operation `expected` returns for its source account. Resubmitting the
   * same transaction is safe.
   */
  async submit(signedXdr: string, expected: (source: string) => SorobanOperation): Promise<SubmitResult> {
    const tx = this.parse(signedXdr);
    if (tx.signatures.length === 0) throw new BadRequestException('The transaction is not signed');
    const [operation, ...rest] = tx.operations;
    if (rest.length || operation?.type !== 'invokeHostFunction' || operation.source) {
      throw new BadRequestException('Unexpected transaction contents');
    }
    const wanted = expected(tx.source).body.value as xdr.InvokeHostFunctionOp;
    if (operation.func.toXdr('base64') !== wanted.hostFunction.toXdr('base64')) {
      throw new BadRequestException('The signed transaction does not match this request');
    }

    const hash = Buffer.from(tx.hash()).toString('hex');
    try {
      // On a retry the transaction may already be in a ledger. Sending it again
      // would then be refused, so look it up first.
      const known = await this.server.getTransaction(hash);
      if (known.status === 'NOT_FOUND') await this.send(tx);
    } catch (e) {
      throw e instanceof HttpException ? e : this.unavailable(e);
    }

    const result = await this.server.pollTransaction(hash, { attempts: 20 }).catch((e) => {
      throw this.unavailable(e);
    });
    if (result.status === 'FAILED') throw new BadRequestException(`Transaction ${hash} failed on the network`);
    if (result.status === 'NOT_FOUND') return { hash: hash, status: 'PENDING' };
    return { hash: hash, status: 'SUCCESS', ledger: result.ledger, returnValue: result.returnValue };
  }

  private async send(tx: Transaction): Promise<void> {
    const sent = await this.server.sendTransaction(tx);
    if (sent.status === 'TRY_AGAIN_LATER') {
      throw new ServiceUnavailableException('The network is busy. Try again in a moment.');
    }
    if (sent.status === 'ERROR') {
      this.logger.warn(`Transaction ${sent.hash} rejected: ${sent.errorResult?.toXdr('base64')}`);
      throw new BadRequestException('The network rejected this transaction. Prepare a new one and try again.');
    }
  }

  transfer(from: string, paymentAddress: string, amount: string): SorobanOperation {
    return Operation.invokeContractFunction({
      contract: config.assetContract,
      function: 'transfer',
      args: [
        new Address(from).toScVal(),
        new Address(paymentAddress).toScVal(),
        nativeToScVal(BigInt(amount), { type: 'i128' }),
      ],
    });
  }

  withdraw(vault: string, to: string, amount: bigint): SorobanOperation {
    return Operation.invokeContractFunction({
      contract: vault,
      function: 'withdraw',
      args: [new Address(to).toScVal(), nativeToScVal(amount, { type: 'i128' })],
    });
  }

  /** The salt is derived from the merchant, so each wallet and merchant pair maps to one vault. */
  deployVault(owner: string, merchantId: string): SorobanOperation {
    return Operation.createCustomContract({
      address: new Address(owner),
      wasmHash: Buffer.from(config.vaultWasmHash, 'hex'),
      salt: createHash('sha256').update(merchantId).digest(),
      constructorArgs: [new Address(owner).toScVal(), new Address(config.assetContract).toScVal()],
    });
  }

  /** USDC held by an account or contract, or null if an account has no trustline. */
  async usdcBalance(address: string): Promise<bigint | null> {
    try {
      const { balanceEntry } = await this.server.getAssetBalance(address, config.asset, config.networkPassphrase);
      if (balanceEntry) return BigInt(balanceEntry.amount);
      return StrKey.isValidContract(address) ? 0n : null;
    } catch (e) {
      if (/not found|no trustline/i.test(String(e))) return StrKey.isValidContract(address) ? 0n : null;
      throw this.unavailable(e);
    }
  }

  /** Confirms from the transaction itself that it succeeded and emitted this event. */
  async transactionContainsEvent(event: rpc.Api.EventResponse): Promise<boolean> {
    const tx = await this.server.getTransaction(event.txHash);
    if (tx.status === 'NOT_FOUND') throw new Error(`Transaction ${event.txHash} is not available from RPC yet`);
    if (tx.status !== 'SUCCESS' || tx.ledger !== event.ledger) return false;
    const topics = event.topic.map((t) => t.toXdr('base64')).join();
    const data = event.value.toXdr('base64');
    const contract = event.contractId?.toString();
    return tx.events.contractEventsXdr.flat().some((e) => {
      const body = e.body.value as xdr.ContractEventV0;
      return (
        e.contractId != null &&
        StrKey.encodeContract(e.contractId.toXdr()) === contract &&
        body.topics.map((t) => t.toXdr('base64')).join() === topics &&
        body.data.toXdr('base64') === data
      );
    });
  }

  addressFrom(value: xdr.ScVal): string {
    return String(scValToNative(value));
  }

  private parse(signedXdr: string): Transaction {
    try {
      const tx = TransactionBuilder.fromXdr(signedXdr, config.networkPassphrase);
      if (tx instanceof Transaction) return tx;
    } catch {
      // Reported below.
    }
    throw new BadRequestException('The wallet returned an invalid transaction');
  }

  private unavailable(e: unknown): ServiceUnavailableException {
    this.logger.error(`Stellar RPC error: ${String(e)}`);
    return new ServiceUnavailableException('Stellar Testnet is not responding. Try again in a moment.');
  }
}
