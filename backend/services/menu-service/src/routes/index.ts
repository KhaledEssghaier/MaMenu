import { getService } from "@mamenu/backend-shared";
import { Router } from "express";

/**
 * Routes du menu-service.
 * Menu : catégories, produits, options, badges, menus selon l'heure, photos.
 * Construit à l'étape 2 : pour l'instant, seule la description du service est exposée.
 */
export function createRouter(): Router {
  const router = Router();
  const service = getService("menu-service");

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
