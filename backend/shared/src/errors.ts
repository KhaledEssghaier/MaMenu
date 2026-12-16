import type { ErrorRequestHandler, RequestHandler } from "express";
import type { Logger } from "pino";

/** Erreur prévue, renvoyée telle quelle au client avec son code HTTP. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** Réponse standard pour une adresse inconnue. */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new HttpError(404, "not_found", `Adresse inconnue : ${req.method} ${req.path}`));
};

/**
 * Transforme toute erreur en réponse JSON uniforme :
 * { error: { code, message, requestId } }.
 * Les erreurs imprévues sont journalisées et ne montrent aucun détail interne.
 */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    const requestId = req.headers["x-request-id"];
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message, requestId } });
      return;
    }
    // JSON mal formé envoyé par le client
    if (err?.type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "invalid_json", message: "Corps JSON invalide", requestId } });
      return;
    }
    // Corps trop gros (limite d'express.json / express.raw)
    if (err?.type === "entity.too.large") {
      res.status(413).json({ error: { code: "payload_too_large", message: "Envoi trop volumineux", requestId } });
      return;
    }
    logger.error({ err, requestId }, "Erreur imprévue");
    res.status(500).json({ error: { code: "internal_error", message: "Erreur interne", requestId } });
  };
}
