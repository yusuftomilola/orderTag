import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { StrKey } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { StellarService } from '../stellar/stellar.service';
import { fromAtomic } from './amount';
import { config } from './config';
import { signedSchema } from './schemas';
import { ZodPipe } from './zod.pipe';

const addressSchema = z.object({
  address: z.string().refine((v) => StrKey.isValidEd25519PublicKey(v), 'Connect a valid Stellar account'),
});

/** Public helpers that get a customer's or merchant's wallet ready to hold USDC. */
@Controller('wallet')
export class WalletController {
  constructor(private readonly stellar: StellarService) {}

  /** `usdc` is null when the account has no USDC trustline. */
  @Post('balance')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async balance(@Body(new ZodPipe(addressSchema)) { address }: z.infer<typeof addressSchema>) {
    const balance = await this.stellar.usdcBalance(address);
    return { usdc: balance === null ? null : fromAtomic(balance, config.assetDecimals) };
  }

  @Post('trustline/prepare')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async prepare(@Body(new ZodPipe(addressSchema)) { address }: z.infer<typeof addressSchema>) {
    return { xdr: await this.stellar.prepareTrustline(address) };
  }

  @Post('trustline/submit')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async submit(@Body(new ZodPipe(signedSchema)) { signedXdr }: z.infer<typeof signedSchema>) {
    const { hash, status } = await this.stellar.submitTrustline(signedXdr);
    return { hash, status };
  }
}
