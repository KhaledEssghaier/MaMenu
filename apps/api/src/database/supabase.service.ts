import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../config/env.js';

export type DatabaseStatus = 'ok' | 'unreachable' | 'not_configured';

/**
 * Accès à la base Supabase depuis le backend.
 * Le client utilise la clé service_role : chaque module doit donc vérifier
 * lui-même qui a le droit de faire quoi (les règles RLS de la base restent
 * une deuxième protection pour les accès directs).
 */
@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  private readonly client: SupabaseClient | null;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('SUPABASE_URL', { infer: true });
    const key = config.get('SUPABASE_SERVICE_ROLE_KEY', { infer: true });
    this.client =
      url && key
        ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
        : null;
    if (!this.client) {
      this.logger.warn('Supabase non configuré : la base ne sera pas accessible.');
    }
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  /** Client administrateur. Lève une erreur si la base n'est pas configurée. */
  get admin(): SupabaseClient {
    if (!this.client) throw new Error('Supabase non configuré');
    return this.client;
  }

  /** Vérifie que la base répond, sans lire de données. */
  async ping(): Promise<DatabaseStatus> {
    if (!this.client) return 'not_configured';
    const { error } = await this.client
      .from('establishments')
      .select('id', { head: true, count: 'exact' })
      .limit(1);
    if (error) {
      this.logger.error(`Base injoignable : ${error.message}`);
      return 'unreachable';
    }
    return 'ok';
  }
}
