import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ReconcilerService } from '../payments/reconciler.service';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(private readonly reconciler: ReconcilerService) {}

  @Get()
  health() {
    return { status: 'ok', lastScanAt: this.reconciler.lastSuccessAt };
  }
}
