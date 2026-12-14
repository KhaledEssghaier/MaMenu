import { getService, type ServiceContext } from "@mamenu/backend-shared";
import { Router } from "express";

/**
 * Routes du establishment-service.
 * Cafés et restaurants : fiche, équipe, tables et QR, personnalisation.
 * Construit à l'étape 1 : pour l'instant, seule la description du service est exposée.
 */
export function createRouter({ db }: ServiceContext): Router {
  const router = Router();
  const service = getService("establishment-service");

  router.get("/", (_req, res) => {
    res.json({
      service: service.name,
      description: service.description,
      tables: service.tables,
      step: service.step,
      status: "à construire",
      database: db ? "configurée" : "non configurée",
    });
  });

  return router;
}
