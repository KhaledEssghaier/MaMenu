import { getService, type ServiceContext } from "@mamenu/backend-shared";
import { Router } from "express";

/**
 * Routes du auth-service.
 * Connexions : patron par e-mail, équipe par nom et PIN, Admin avec double authentification.
 * Construit à l'étape 1 : pour l'instant, seule la description du service est exposée.
 */
export function createRouter({ db }: ServiceContext): Router {
  const router = Router();
  const service = getService("auth-service");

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
