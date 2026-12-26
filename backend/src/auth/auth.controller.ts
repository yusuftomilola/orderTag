import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Repository } from 'typeorm';
import { z } from 'zod';
import { config } from '../common/config';
import { isUniqueViolation } from '../common/db-errors';
import { ZodPipe } from '../common/zod.pipe';
import { Merchant } from '../database/entities';
import { AuthGuard, CurrentMerchant, SESSION_COOKIE } from './auth.guard';
import { hashPassword, verifyPassword } from './password';

const email = z.string().trim().toLowerCase().max(254).pipe(z.string().email('Enter a valid email address'));
const businessName = z.string().trim().min(2, 'Enter your business name').max(120);
const registerSchema = z.object({
  businessName,
  email,
  password: z.string().min(10, 'Use at least 10 characters').max(200),
});
const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
const profileSchema = z.object({ businessName });

const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' } as const;
// Compared against when the email is unknown, so response time does not reveal it.
const dummyHash = hashPassword('no such account');

const profile = (m: Merchant) => ({
  id: m.id,
  businessName: m.businessName,
  email: m.email,
  walletAddress: m.walletAddress,
  vaultContractAddress: m.vaultContractAddress,
  network: m.network,
  createdAt: m.createdAt,
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(Merchant) private readonly merchants: Repository<Merchant>,
  ) {}

  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async register(
    @Body(new ZodPipe(registerSchema)) body: z.infer<typeof registerSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const merchant = this.merchants.create({
      businessName: body.businessName,
      email: body.email,
      passwordHash: await hashPassword(body.password),
      network: config.network,
      assetContractAddress: config.assetContract,
    });
    try {
      await this.merchants.save(merchant);
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('An account with this email already exists');
      throw e;
    }
    await this.startSession(res, merchant.id);
    return profile(merchant);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(
    @Body(new ZodPipe(loginSchema)) body: z.infer<typeof loginSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.merchants.findOne({
      where: { email: body.email },
      select: { id: true, passwordHash: true },
    });
    const valid = await verifyPassword(body.password, row?.passwordHash ?? (await dummyHash));
    if (!row || !valid) throw new UnauthorizedException('Email or password is incorrect');
    await this.startSession(res, row.id);
    return profile(await this.merchants.findOneByOrFail({ id: row.id }));
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, cookieOptions);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentMerchant() merchant: Merchant) {
    return profile(merchant);
  }

  @Patch('me')
  @UseGuards(AuthGuard)
  async update(
    @CurrentMerchant() merchant: Merchant,
    @Body(new ZodPipe(profileSchema)) body: z.infer<typeof profileSchema>,
  ) {
    await this.merchants.update(merchant.id, body);
    return profile({ ...merchant, ...body });
  }

  private async startSession(res: Response, merchantId: string) {
    const token = await this.jwt.signAsync({ sub: merchantId });
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
  }
}
