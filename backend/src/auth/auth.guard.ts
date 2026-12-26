import { CanActivate, ExecutionContext, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';
import { Merchant } from '../database/entities';

export const SESSION_COOKIE = 'ordertag_session';

type AuthedRequest = Request & { merchant: Merchant };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(Merchant) private readonly merchants: Repository<Merchant>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token: unknown = request.cookies?.[SESSION_COOKIE];
    const payload =
      typeof token === 'string' ? await this.jwt.verifyAsync<{ sub: string }>(token).catch(() => null) : null;
    const merchant = payload && (await this.merchants.findOneBy({ id: payload.sub }));
    if (!merchant) throw new UnauthorizedException('Sign in to continue');
    request.merchant = merchant;
    return true;
  }
}

export const CurrentMerchant = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthedRequest>().merchant,
);
