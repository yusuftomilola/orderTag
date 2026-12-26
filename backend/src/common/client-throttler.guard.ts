import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { config } from './config';

/** Rate limits by visitor address, read from CLIENT_IP_HEADER when that is set. */
@Injectable()
export class ClientThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Request): Promise<string> {
    const header = config.clientIpHeader && req.get(config.clientIpHeader);
    return header || req.ip || 'unknown';
  }
}
