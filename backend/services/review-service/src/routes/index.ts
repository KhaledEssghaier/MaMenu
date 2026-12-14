import { getService } from "@mamenu/backend-shared";
import { Router } from "express";

/**
 * Routes du review-service.
 * Avis clients, alerte d'avis négatif, statistiques.
 * Construit à l'étape 4 : pour l'instant, seule la description du service est exposée.
 */
export function createRouter(): Router {
  const router = Router();
  const service = getService("review-service");

  router.get("/", (_req, res) => {
    res.json({
      service: service.name,
      description: service.description,
      tables: service.tables,
      step: service.step,
      status: "à construire",
    });
  });

  return router;
}
