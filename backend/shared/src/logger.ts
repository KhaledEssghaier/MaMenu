import { pino, type Logger } from "pino";

/** Journal JSON, une ligne par évènement, avec le nom du service. */
export function createLogger(service: string, level = "info"): Logger {
  return pino({
    name: service,
    level,
    // Ne jamais écrire de secret ou de PIN dans les journaux.
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        'req.headers["x-internal-token"]',
        "*.pin",
        "*.password",
      ],
      censor: "[masqué]",
    },
  });
}

export type { Logger };
