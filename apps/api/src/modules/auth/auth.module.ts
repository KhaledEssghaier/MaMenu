import { Module } from '@nestjs/common';

/**
 * Connexions : patron par e-mail (Supabase Auth), équipe par nom et PIN sur un appareil lié, Admin avec double authentification. Délivre les jetons et vérifie les rôles (patron, responsable, serveur, chef, admin).
 *
 * Développé à : Étape 1.
 * Ce module ne dépend des autres que par leurs services exportés, pour
 * pouvoir devenir un microservice séparé plus tard sans réécriture.
 */
@Module({})
export class AuthModule {}
