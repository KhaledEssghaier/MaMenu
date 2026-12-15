import {
  createServiceClient,
  DEV_JWT_SECRET,
  getService,
  HttpError,
  OWNER_TOKEN_TTL_SECONDS,
  parseInput,
  PIN_PATTERN,
  requireUser,
  signToken,
  STAFF_ROLES,
  UUID_PATTERN,
  type Database,
  type Logger,
  type ServiceContext,
} from "@mamenu/backend-shared";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { createSupabaseOwnerAuth, type OwnerAuthProvider } from "../owner-auth.js";
import {
  attemptsLimiter,
  createOwnershipChecker,
  newDeviceToken,
  newLinkCode,
  sha256,
} from "../security.js";

export interface AuthDependencies {
  db: Database | null;
  logger: Logger;
  jwtSecret: string;
  /** null tant que Supabase Auth n'est pas configuré */
  ownerAuth: OwnerAuthProvider | null;
  /** Lève 404 si userId n'est pas le patron du café */
  checkOwnership: (establishmentId: string, userId: string) => Promise<void>;
  /** Adresse du frontend, pour les liens des e-mails (confirmation, mot de passe) */
  webUrl?: string;
  /** Limites d'essais par minute et par IP (réduites dans les tests) */
  limits?: { login: number; link: number; pin: number };
}

/** Construit les dépendances réelles à partir de l'environnement. */
export function createRouter({ db, logger, internalToken, env }: ServiceContext): Router {
  const jwtSecret = env.AUTH_JWT_SECRET ?? DEV_JWT_SECRET;
  if (env.NODE_ENV === "production" && jwtSecret === DEV_JWT_SECRET) {
    throw new Error("Configuration invalide : AUTH_JWT_SECRET doit être un vrai secret en production.");
  }
  const ownerAuth =
    env.SUPABASE_URL && env.SUPABASE_ANON_KEY
      ? createSupabaseOwnerAuth({ supabaseUrl: env.SUPABASE_URL, anonKey: env.SUPABASE_ANON_KEY })
      : null;
  if (!ownerAuth) logger.warn("SUPABASE_URL / SUPABASE_ANON_KEY absentes : connexion des patrons indisponible.");
  const establishments = createServiceClient({
    baseUrl: env.ESTABLISHMENT_SERVICE_URL ?? "http://localhost:4002",
    internalToken,
  });
  return createAuthRouter({
    db,
    logger,
    jwtSecret,
    ownerAuth,
    checkOwnership: createOwnershipChecker(establishments),
    webUrl: env.WEB_URL,
  });
}

const email = z.string().trim().toLowerCase().email().max(200);
const password = z.string().min(8).max(200);
const uuid = z.string().regex(UUID_PATTERN);
const pin = z.string().regex(PIN_PATTERN);

type Handler = (req: Request, res: Response) => Promise<void>;
/** Transmet les erreurs des fonctions async au gestionnaire d'erreurs commun. */
const handle = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

export function createAuthRouter(deps: AuthDependencies): Router {
  const { jwtSecret, ownerAuth, checkOwnership, webUrl, limits = { login: 10, link: 10, pin: 20 } } = deps;
  const router = Router();

  router.get("/", (_req, res) => {
    const service = getService("auth-service");
    res.json({ service: service.name, description: service.description, step: service.step });
  });

  const database = (): Database => {
    if (!deps.db) throw new HttpError(503, "database_unavailable", "Base de données non configurée");
    return deps.db;
  };
  const provider = (): OwnerAuthProvider => {
    if (!ownerAuth) throw new HttpError(503, "auth_provider_unavailable", "Connexion des patrons pas encore configurée");
    return ownerAuth;
  };
  const ownerOf = async (req: Request, establishmentId: string) => {
    await checkOwnership(establishmentId, req.user!.sub);
  };

  /** Appareil lié qui fait la demande (en-tête x-device-token), ou 401. */
  async function currentDevice(req: Request): Promise<{ id: string; establishmentId: string }> {
    const token = req.headers["x-device-token"];
    if (typeof token !== "string" || token.length < 20 || token.length > 200) {
      throw new HttpError(401, "device_not_linked", "Cet appareil n'est pas lié au café");
    }
    const { rows } = await database().query<{ id: string; establishment_id: string }>(
      `update public.staff_devices set last_seen_at = now()
        where token_hash = $1 and revoked_at is null
        returning id, establishment_id`,
      [sha256(token)],
    );
    if (!rows[0]) throw new HttpError(401, "device_not_linked", "Cet appareil n'est pas lié au café");
    return { id: rows[0].id, establishmentId: rows[0].establishment_id };
  }

  // -------------------------------------------------------------------
  // Patron : compte, connexion, mot de passe oublié
  // -------------------------------------------------------------------
  router.post(
    "/owner/signup",
    attemptsLimiter(limits.login),
    handle(async (req, res) => {
      const body = parseInput(z.object({ email, password }), req.body);
      await provider().signUp(body.email, body.password, webUrl ? `${webUrl}/fr/connexion` : undefined);
      // Même réponse que l'e-mail soit déjà inscrit ou non
      res.status(202).json({ status: "confirmation_sent" });
    }),
  );

  router.post(
    "/owner/login",
    attemptsLimiter(limits.login),
    handle(async (req, res) => {
      const body = parseInput(z.object({ email, password: z.string().min(1).max(200) }), req.body);
      const account = await provider().signIn(body.email, body.password);
      if (!account) throw new HttpError(401, "invalid_credentials", "E-mail ou mot de passe incorrect");
      const expiresAt = new Date(Date.now() + OWNER_TOKEN_TTL_SECONDS * 1000);
      const token = await signToken({ kind: "owner", sub: account.userId, email: account.email }, jwtSecret, expiresAt);
      res.json({ token, expiresAt: expiresAt.toISOString(), user: { id: account.userId, email: account.email } });
    }),
  );

  router.post(
    "/owner/password-reset",
    attemptsLimiter(limits.login),
    handle(async (req, res) => {
      const body = parseInput(z.object({ email }), req.body);
      await provider().sendPasswordReset(body.email, webUrl ? `${webUrl}/fr/mot-de-passe` : undefined);
      res.status(202).json({ status: "email_sent_if_account_exists" });
    }),
  );

  router.post(
    "/owner/confirm",
    attemptsLimiter(limits.login),
    handle(async (req, res) => {
      const body = parseInput(
        z.object({ tokenHash: z.string().min(10).max(200), type: z.enum(["signup", "email"]).default("email") }),
        req.body,
      );
      await provider().confirmEmail(body.tokenHash, body.type);
      res.json({ status: "confirmed" });
    }),
  );

  router.post(
    "/owner/password-update",
    attemptsLimiter(limits.login),
    handle(async (req, res) => {
      const body = parseInput(z.object({ tokenHash: z.string().min(10).max(200), password }), req.body);
      await provider().updatePasswordWithRecovery(body.tokenHash, body.password);
      res.json({ status: "password_updated" });
    }),
  );

  router.get("/me", requireUser(), (req, res) => {
    res.json({ user: req.user });
  });

  // -------------------------------------------------------------------
  // Appareils liés (tablette ou téléphone du comptoir)
  // -------------------------------------------------------------------
  router.post(
    "/devices/link-codes",
    requireUser("owner"),
    handle(async (req, res) => {
      const body = parseInput(z.object({ establishmentId: uuid }), req.body);
      await ownerOf(req, body.establishmentId);
      // Un code à 6 chiffres déjà utilisé ou expiré peut être réutilisé : on réessaie en cas de collision
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = newLinkCode();
        const { rows } = await database().query<{ expires_at: Date }>(
          `insert into public.device_link_codes (code_hash, establishment_id)
           values ($1, $2)
           on conflict (code_hash) do update
             set establishment_id = excluded.establishment_id, created_at = now(),
                 expires_at = now() + interval '10 minutes', used_at = null
             where device_link_codes.used_at is not null or device_link_codes.expires_at < now()
           returning expires_at`,
          [sha256(code), body.establishmentId],
        );
        if (rows[0]) {
          res.status(201).json({ code, expiresAt: rows[0].expires_at.toISOString() });
          return;
        }
      }
      throw new HttpError(503, "try_again", "Réessayez dans un instant");
    }),
  );

  router.post(
    "/devices/link",
    attemptsLimiter(limits.link),
    handle(async (req, res) => {
      const body = parseInput(
        z.object({ code: z.string().regex(/^[0-9]{6}$/), label: z.string().trim().min(1).max(60) }),
        req.body,
      );
      const result = await database().transaction(async (client) => {
        const used = await client.query<{ establishment_id: string }>(
          `update public.device_link_codes set used_at = now()
            where code_hash = $1 and used_at is null and expires_at > now()
            returning establishment_id`,
          [sha256(body.code)],
        );
        const establishmentId = used.rows[0]?.establishment_id;
        if (!establishmentId) throw new HttpError(400, "invalid_code", "Code invalide ou expiré");
        const deviceToken = newDeviceToken();
        const device = await client.query<{ id: string }>(
          `insert into public.staff_devices (establishment_id, label, token_hash)
           values ($1, $2, $3) returning id`,
          [establishmentId, body.label, sha256(deviceToken)],
        );
        return { deviceId: device.rows[0].id, establishmentId, deviceToken };
      });
      // Le jeton n'est montré qu'une fois : l'appareil le garde
      res.status(201).json(result);
    }),
  );

  router.get(
    "/devices",
    requireUser("owner"),
    handle(async (req, res) => {
      const query = parseInput(z.object({ establishmentId: uuid }), req.query);
      await ownerOf(req, query.establishmentId);
      const { rows } = await database().query(
        `select id, label, created_at as "createdAt", last_seen_at as "lastSeenAt"
           from public.staff_devices
          where establishment_id = $1 and revoked_at is null
          order by created_at`,
        [query.establishmentId],
      );
      res.json({ devices: rows });
    }),
  );

  router.delete(
    "/devices/:id",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = parseInput(uuid, req.params.id);
      const { rows } = await database().query<{ establishment_id: string }>(
        "select establishment_id from public.staff_devices where id = $1 and revoked_at is null",
        [id],
      );
      if (!rows[0]) throw new HttpError(404, "not_found", "Appareil introuvable");
      await ownerOf(req, rows[0].establishment_id);
      // Retirer l'appareil coupe aussi les sessions ouvertes dessus (app.staff_session_valid)
      await database().query("update public.staff_devices set revoked_at = now() where id = $1", [id]);
      res.status(204).end();
    }),
  );

  // -------------------------------------------------------------------
  // Équipe : gestion par le patron
  // -------------------------------------------------------------------
  router.get(
    "/staff",
    requireUser("owner"),
    handle(async (req, res) => {
      const query = parseInput(z.object({ establishmentId: uuid }), req.query);
      await ownerOf(req, query.establishmentId);
      const { rows } = await database().query(
        `select id, display_name as name, role, active, locked_until as "lockedUntil", created_at as "createdAt"
           from public.staff where establishment_id = $1 order by display_name`,
        [query.establishmentId],
      );
      res.json({ staff: rows });
    }),
  );

  router.post(
    "/staff",
    requireUser("owner"),
    handle(async (req, res) => {
      const body = parseInput(
        z.object({
          establishmentId: uuid,
          name: z.string().trim().min(1).max(40),
          role: z.enum(STAFF_ROLES),
          pin,
        }),
        req.body,
      );
      await ownerOf(req, body.establishmentId);
      try {
        const { rows } = await database().query<{ id: string }>(
          `insert into public.staff (establishment_id, display_name, role, pin_hash)
           values ($1, $2, $3, extensions.crypt($4, extensions.gen_salt('bf')))
           returning id`,
          [body.establishmentId, body.name, body.role, body.pin],
        );
        res.status(201).json({ id: rows[0].id, name: body.name, role: body.role });
      } catch (err) {
        if ((err as { code?: string }).code === "23505") {
          throw new HttpError(409, "name_taken", "Un employé porte déjà ce nom dans ce café");
        }
        throw err;
      }
    }),
  );

  /** Employé d'un café du patron connecté, ou 404 */
  async function ownedStaff(req: Request): Promise<string> {
    const id = parseInput(uuid, req.params.id);
    const { rows } = await database().query<{ establishment_id: string }>(
      "select establishment_id from public.staff where id = $1",
      [id],
    );
    if (!rows[0]) throw new HttpError(404, "not_found", "Employé introuvable");
    await ownerOf(req, rows[0].establishment_id);
    return id;
  }

  router.put(
    "/staff/:id/pin",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = await ownedStaff(req);
      const body = parseInput(z.object({ pin }), req.body);
      await database().transaction(async (client) => {
        await client.query(
          `update public.staff set pin_hash = extensions.crypt($2, extensions.gen_salt('bf')),
                  failed_attempts = 0, locked_until = null where id = $1`,
          [id, body.pin],
        );
        // Nouveau PIN : les sessions ouvertes avec l'ancien sont coupées
        await client.query(
          "update public.staff_sessions set revoked_at = now() where staff_id = $1 and revoked_at is null",
          [id],
        );
      });
      res.status(204).end();
    }),
  );

  router.patch(
    "/staff/:id",
    requireUser("owner"),
    handle(async (req, res) => {
      const id = await ownedStaff(req);
      const body = parseInput(z.object({ active: z.boolean() }), req.body);
      await database().query("update public.staff set active = $2 where id = $1", [id, body.active]);
      res.status(204).end();
    }),
  );

  router.post(
    "/sessions/revoke-all",
    requireUser("owner"),
    handle(async (req, res) => {
      const body = parseInput(z.object({ establishmentId: uuid }), req.body);
      await ownerOf(req, body.establishmentId);
      const { rows } = await database().query<{ n: number }>("select app.revoke_all_staff_sessions($1) as n", [
        body.establishmentId,
      ]);
      res.json({ revoked: rows[0].n });
    }),
  );

  // -------------------------------------------------------------------
  // Équipe : connexion par PIN sur un appareil lié
  // -------------------------------------------------------------------
  router.get(
    "/staff/roster",
    attemptsLimiter(limits.pin),
    handle(async (req, res) => {
      const device = await currentDevice(req);
      const { rows } = await database().query(
        `select id, display_name as name, role from public.staff
          where establishment_id = $1 and active order by display_name`,
        [device.establishmentId],
      );
      res.json({ establishmentId: device.establishmentId, staff: rows });
    }),
  );

  router.post(
    "/staff/login",
    attemptsLimiter(limits.pin),
    handle(async (req, res) => {
      const device = await currentDevice(req);
      const body = parseInput(z.object({ staffId: uuid, pin }), req.body);
      const db = database();
      const staff = await db.query<{ role: string; locked: boolean }>(
        `select role, coalesce(locked_until > now(), false) as locked
           from public.staff where id = $1 and establishment_id = $2 and active`,
        [body.staffId, device.establishmentId],
      );
      if (!staff.rows[0]) throw new HttpError(401, "invalid_pin", "Nom ou PIN incorrect");
      if (staff.rows[0].locked) {
        throw new HttpError(423, "pin_locked", "Trop d'erreurs : réessayez dans 5 minutes");
      }
      const check = await db.query<{ ok: boolean }>("select app.verify_staff_pin($1, $2) as ok", [body.staffId, body.pin]);
      if (!check.rows[0]?.ok) throw new HttpError(401, "invalid_pin", "Nom ou PIN incorrect");

      const session = await db.query<{ id: string; expires_at: Date }>(
        `insert into public.staff_sessions (staff_id, establishment_id, device_id)
         values ($1, $2, $3) returning id, expires_at`,
        [body.staffId, device.establishmentId, device.id],
      );
      const { id: sid, expires_at: expiresAt } = session.rows[0];
      const token = await signToken(
        { kind: "staff", sub: body.staffId, est: device.establishmentId, role: staff.rows[0].role, sid },
        jwtSecret,
        expiresAt,
      );
      res.json({ token, expiresAt: expiresAt.toISOString() });
    }),
  );

  router.post(
    "/staff/logout",
    requireUser("staff"),
    handle(async (req, res) => {
      const user = req.user!;
      if (user.kind === "staff") {
        await database().query("update public.staff_sessions set revoked_at = now() where id = $1", [user.sid]);
      }
      res.status(204).end();
    }),
  );

  // -------------------------------------------------------------------
  // Réservé à la gateway
  // -------------------------------------------------------------------
  router.get(
    "/internal/sessions/:sid",
    handle(async (req, res) => {
      const sid = req.params.sid;
      if (typeof sid !== "string" || !UUID_PATTERN.test(sid)) {
        res.json({ valid: false });
        return;
      }
      const { rows } = await database().query<{ valid: boolean }>("select app.staff_session_valid($1) as valid", [sid]);
      res.json({ valid: rows[0]?.valid === true });
    }),
  );

  return router;
}
