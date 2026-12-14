import type { z } from "zod";
import { HttpError } from "./errors.js";

/** Vérifie des données reçues ; renvoie 400 avec le champ en cause sinon. */
export function parseInput<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.join(".") || "données";
    throw new HttpError(400, "invalid_input", `Champ invalide : ${field}`);
  }
  return parsed.data;
}

/** Identifiant au format UUID (sinon la base renverrait une erreur). */
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
