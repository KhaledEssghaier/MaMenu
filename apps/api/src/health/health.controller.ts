import { Controller, Get, HttpCode, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { SupabaseService } from '../database/supabase.service.js';

/**
 * Point de contrôle utilisé par l'hébergeur (Render) pour savoir si le
 * serveur est en vie. Répond 503 si la base est configurée mais injoignable.
 */
@Controller('health')
export class HealthController {
  constructor(private readonly supabase: SupabaseService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async check(@Res({ passthrough: true }) res: Response) {
    const database = await this.supabase.ping();
    if (database === 'unreachable') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return {
      status: database === 'unreachable' ? 'degraded' : 'ok',
      service: 'mamenu-api',
      database,
      time: new Date().toISOString(),
    };
  }
}
