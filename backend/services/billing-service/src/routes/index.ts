import { getService, type ServiceContext } from "@mamenu/backend-shared";
import { Router } from "express";

/**
 * Routes du billing-service.
 * Formules Standard et Premium, essai 14 jours, parrainage, paiements.
 * Construit à l'étape 6 : pour l'instant, seule la description du service est exposée.
 */
export function createRouter({ db }: ServiceContext): Router {
  const router = Router();
  const service = getService("billing-service");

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
