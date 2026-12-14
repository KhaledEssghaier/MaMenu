import { getService } from "@mamenu/backend-shared";
import { Router } from "express";

/**
 * Routes du notification-service.
 * Notifications Web Push : commande prête, avis négatif.
 * Construit à l'étape 3 : pour l'instant, seule la description du service est exposée.
 */
export function createRouter(): Router {
  const router = Router();
  const service = getService("notification-service");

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
