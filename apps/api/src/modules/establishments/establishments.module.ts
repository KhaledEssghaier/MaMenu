import { Module } from '@nestjs/common';

/**
 * Cafés et restaurants : fiche, équipe et PIN, tables et QR (jeton secret par table), appareils liés, personnalisation (thème, logo, couverture).
 *
 * Développé à : Étapes 1 et 2.
 * Ce module ne dépend des autres que par leurs services exportés, pour
 * pouvoir devenir un microservice séparé plus tard sans réécriture.
 */
@Module({})
export class EstablishmentsModule {}
